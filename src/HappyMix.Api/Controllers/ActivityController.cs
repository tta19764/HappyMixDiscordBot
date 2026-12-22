using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Activity;
using MediatR;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="LastSeen">The last time in voice or the last message, over all time.</param>
public sealed record ActiveMember(ulong UserId, long VoiceSeconds, long MutedSeconds, int Messages, DateTimeOffset? LastSeen, DateTimeOffset? JoinedAt, bool IsBot);

/// <param name="Kind">voice, text or forum.</param>
/// <param name="VoiceSeconds">Time with anyone in the channel.</param>
public sealed record ActiveChannel(ulong Id, string Name, string Kind, string? Category, long VoiceSeconds, int Messages, DateTimeOffset? LastSeen, DateTimeOffset CreatedAt, int InVoice);

/// <param name="TrackingSince">Nothing before this is known.</param>
/// <param name="Days">Days (UTC) with activity, oldest first; with no period, the last 90 days.</param>
/// <param name="Complete">False when Discord didn't give the whole member list.</param>
public sealed record ServerActivity(DateTimeOffset? TrackingSince, IReadOnlyList<ActivityDay> Days, IReadOnlyList<ActiveMember> Members, IReadOnlyList<ActiveChannel> Channels, bool Complete);

public sealed record IdleMember(ulong UserId, DateTimeOffset? LastSeen, DateTimeOffset? JoinedAt);

public sealed record IdleChannel(ulong Id, string Name, string Kind, string? Category, DateTimeOffset? LastSeen, DateTimeOffset CreatedAt);

/// <param name="TooShort">Activity is counted for less time than asked, so "nothing" may only mean "not seen yet".</param>
public sealed record IdleList(DateTimeOffset? TrackingSince, bool TooShort, IReadOnlyList<IdleMember> Members, IReadOnlyList<IdleChannel> Channels);

public sealed record CleanUp([Required, MinLength(1), MaxLength(IServerAdministration.CleanupLimit)] IReadOnlyList<ulong> Ids, [Range(14, 365)] int IdleDays);

/// <summary>Who and which channels are active, and removing those that aren't.</summary>
[Route("api/v1/servers/{guildId}/activity")]
[ServerMember(Administrator = true)]
public sealed class ActivityController(IActivityStore activity, IServerAdministration administration, ISender sender, IClock clock) : ApiController
{
    /// <summary>Everyone's and every channel's activity.</summary>
    /// <param name="guildId">The server.</param>
    /// <param name="days">How many days back; without it everything since counting began.</param>
    /// <param name="cancellationToken">Stops the read.</param>
    [HttpGet(Name = "getActivity")]
    public async Task<ActionResult<ServerActivity>> Get(ulong guildId, [Range(1, 365)] int? days, CancellationToken cancellationToken)
    {
        // Activity is kept by day (UTC); today is the last of them.
        var today = new DateTimeOffset(clock.UtcNow.UtcDateTime.Date, TimeSpan.Zero);
        DateTimeOffset? since = days is { } count ? today.AddDays(1 - count) : null;
        var census = await administration.CensusAsync(guildId, cancellationToken);
        var members = (await activity.MembersAsync(guildId, since, cancellationToken)).ToDictionary(total => total.Id);
        var channels = (await activity.ChannelsAsync(guildId, since, cancellationToken)).ToDictionary(total => total.Id);
        ActiveMember Member(AdminMember member)
        {
            var total = members.GetValueOrDefault(member.Id);
            return new(member.Id, total?.VoiceSeconds ?? 0, total?.MutedSeconds ?? 0, total?.Messages ?? 0, total?.LastSeen, member.JoinedAt, member.IsBot);
        }
        ActiveChannel Channel(AdminChannel channel)
        {
            var total = channels.GetValueOrDefault(channel.Id);
            return new(channel.Id, channel.Name, channel.Kind, channel.Category, total?.VoiceSeconds ?? 0, total?.Messages ?? 0, total?.LastSeen, channel.CreatedAt, channel.InVoice);
        }
        return new ServerActivity(await activity.TrackingSinceAsync(guildId, cancellationToken),
            await activity.DaysAsync(guildId, since ?? today.AddDays(-89), census.Members.Where(member => member.IsBot).Select(member => member.Id).ToArray(), cancellationToken),
            census.Members.Select(Member).ToArray(), census.Channels.Select(Channel).ToArray(), census.Complete);
    }

    /// <summary>Members and channels without activity for that many days, longest first. Bots, the owner, administrators, anyone whose linked account was active, and channels the server needs are left out.</summary>
    [HttpGet("idle", Name = "getIdle")]
    public async Task<ActionResult<IdleList>> Idle(ulong guildId, [Range(14, 365)] int days, CancellationToken cancellationToken)
    {
        var before = clock.UtcNow.AddDays(-days);
        var census = await administration.CensusAsync(guildId, cancellationToken);
        var members = (await sender.Send(new GetLastActiveQuery(guildId), cancellationToken)).Value;
        var channels = (await activity.ChannelsAsync(guildId, null, cancellationToken)).ToDictionary(total => total.Id, total => total.LastSeen);
        var quiet = census.Channels.Where(channel => channel is { Protected: false, InVoice: 0 } && channel.CreatedAt < before && !(channels.GetValueOrDefault(channel.Id) >= before)).ToArray();
        // Counting started at some point; Discord's newest message fills the gap for channels that look quiet.
        var newest = await administration.LastMessagesAsync(guildId, quiet.Select(channel => channel.Id).ToArray(), cancellationToken);
        DateTimeOffset? Last(ulong channel) => newest.TryGetValue(channel, out var posted) && !(channels.GetValueOrDefault(channel) > posted) ? posted : channels.GetValueOrDefault(channel);
        var since = await activity.TrackingSinceAsync(guildId, cancellationToken);
        return new IdleList(since, since is null || since > before,
            // Without the whole list nobody is offered: someone's roles may be unknown.
            !census.Complete ? [] : census.Members.Where(member => member is { IsBot: false, Protected: false } && !(member.JoinedAt >= before) && !(members.GetValueOrDefault(member.Id) >= before))
                .Select(member => new IdleMember(member.Id, members.TryGetValue(member.Id, out var last) ? last : null, member.JoinedAt)).OrderBy(member => member.LastSeen ?? DateTimeOffset.MinValue).ThenBy(member => member.JoinedAt).ToArray(),
            quiet.Select(channel => new IdleChannel(channel.Id, channel.Name, channel.Kind, channel.Category, Last(channel.Id), channel.CreatedAt))
                .Where(channel => !(channel.LastSeen >= before)).OrderBy(channel => channel.LastSeen ?? DateTimeOffset.MinValue).ThenBy(channel => channel.CreatedAt).ToArray());
    }

    /// <summary>Removes members from the server. Anyone active again is skipped.</summary>
    [HttpPost("idle/members/remove", Name = "removeIdleMembers")]
    public async Task<ActionResult<CleanupResult>> RemoveMembers(ulong guildId, CleanUp input, CancellationToken cancellationToken) =>
        await administration.KickInactiveAsync(guildId, UserId, input.Ids, input.IdleDays, cancellationToken);

    /// <summary>Deletes channels with everything in them. A channel used again is skipped.</summary>
    [HttpPost("idle/channels/delete", Name = "deleteIdleChannels")]
    public async Task<ActionResult<CleanupResult>> DeleteChannels(ulong guildId, CleanUp input, CancellationToken cancellationToken) =>
        await administration.DeleteQuietChannelsAsync(guildId, UserId, input.Ids, input.IdleDays, cancellationToken);
}
