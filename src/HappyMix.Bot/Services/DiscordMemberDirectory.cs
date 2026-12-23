using System.Collections.Concurrent;
using Discord;
using Discord.Net;
using Discord.WebSocket;
using MediatR;

namespace HappyMix.Bot.Services;

/// <summary>Display data for a Discord user, or a fallback for someone who left the server.</summary>
public sealed record MemberProfile(ulong Id, string DisplayName, string? Username, string? AvatarUrl, bool InServer, bool IsBot)
{
    /// <summary>Ids of their Discord roles, without @everyone.</summary>
    public IReadOnlyCollection<ulong> Roles { get; init; } = [];

    public static MemberProfile Missing(ulong id) => new(id, "", null, null, InServer: false, IsBot: false);
}

/// <summary>Resolves group rosters without one Discord request per member.</summary>
public interface IMemberDirectory
{
    /// <summary>Server members keyed by ID. <c>Available</c> is false when Discord refused the member list.</summary>
    Task<(IReadOnlyDictionary<ulong, MemberProfile> Members, bool Available)> GetMembersAsync(ulong guildId,
        CancellationToken cancellationToken = default);

    /// <summary>Drops the server's cached member list; the next read loads it again.</summary>
    Task Forget(ulong guildId);
}

/// <summary>
/// Lists server members with paged REST calls (1,000 per page) and caches the result. Discord's join, leave, ban and
/// member-update events clear a server's list at once; <see cref="Lifetime"/> only covers events the bot missed.
/// Listing members needs the Server Members Intent in the Developer Portal; without it rosters fall back to IDs.
/// </summary>
internal sealed class DiscordMemberDirectory : IMemberDirectory
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(10);
    private readonly DiscordSocketClient client;
    private readonly ConcurrentDictionary<ulong, (DateTimeOffset Loaded, IReadOnlyDictionary<ulong, MemberProfile> Members)> cache = new();
    private readonly ConcurrentDictionary<ulong, SemaphoreSlim> locks = new();
    /// <summary>Goes up with every change event, so a list loaded while a member changed isn't kept.</summary>
    private readonly ConcurrentDictionary<ulong, long> versions = new();

    public DiscordMemberDirectory(DiscordSocketClient client)
    {
        this.client = client;
        client.UserJoined += member => Forget(member.Guild.Id);
        client.UserLeft += (guild, _) => Forget(guild.Id);
        client.UserBanned += (_, guild) => Forget(guild.Id);
        client.GuildMemberUpdated += (_, member) => Forget(member.Guild.Id);
    }

    public Task Forget(ulong guildId)
    {
        versions.AddOrUpdate(guildId, 1, (_, version) => version + 1);
        cache.TryRemove(guildId, out _);
        return Task.CompletedTask;
    }

    public async Task<(IReadOnlyDictionary<ulong, MemberProfile> Members, bool Available)> GetMembersAsync(ulong guildId,
        CancellationToken cancellationToken = default)
    {
        if (cache.TryGetValue(guildId, out var hit) && DateTimeOffset.UtcNow - hit.Loaded < Lifetime)
            return (hit.Members, true);

        var gate = locks.GetOrAdd(guildId, _ => new SemaphoreSlim(1));
        await gate.WaitAsync(cancellationToken);
        try
        {
            if (cache.TryGetValue(guildId, out hit) && DateTimeOffset.UtcNow - hit.Loaded < Lifetime)
                return (hit.Members, true);

            long version = versions.GetValueOrDefault(guildId);
            var members = new Dictionary<ulong, MemberProfile>();
            var guild = await client.Rest.GetGuildAsync(guildId);
            await foreach (var page in guild.GetUsersAsync().WithCancellation(cancellationToken))
            {
                foreach (var member in page)
                    members[member.Id] = new MemberProfile(member.Id, member.DisplayName, member.Username,
                        member.GetDisplayAvatarUrl(size: 64), InServer: true, member.IsBot) { Roles = member.RoleIds.Where(role => role != guildId).ToArray() };
            }

            // A member changed while the list was loading: use it this once, but don't keep it.
            if (versions.GetValueOrDefault(guildId) == version)
                cache[guildId] = (DateTimeOffset.UtcNow, members);
            return (members, true);
        }
        catch (HttpException)
        {
            return (new Dictionary<ulong, MemberProfile>(), false);
        }
        finally
        {
            gate.Release();
        }
    }
}

/// <summary>
/// Sends the Accept/Decline direct message used by both the slash command and the dashboard. During the member's
/// do-not-disturb it waits (and counts as delivered); it goes out afterwards only if the invitation is still open.
/// </summary>
internal static class GroupInviteMessages
{
    public static async Task<bool> SendAsync(ISender sender, IUser member, ulong guildId, string guildName, string groupName, Guid token)
    {
        var payload = new HappyMix.Application.Quiet.HeldGroupInvite(guildId, guildName, groupName, member.Id, token);
        if ((await sender.Send(new HappyMix.Application.Quiet.HoldIfQuietCommand(member.Id, HappyMix.Application.Quiet.HeldKinds.GroupInvite,
                token.ToString("N"), System.Text.Json.JsonSerializer.Serialize(payload, HappyMix.Application.Quiet.HeldKinds.Json)))).Value)
            return true;
        return await SendNowAsync(member, guildId, guildName, groupName, token);
    }

    public static async Task<bool> SendNowAsync(IUser member, ulong guildId, string guildName, string groupName, Guid token)
    {
        var buttons = new ComponentBuilder()
            .WithButton("Accept", $"group-invite:accept:{guildId}:{token:N}", ButtonStyle.Success)
            .WithButton("Decline", $"group-invite:decline:{guildId}:{token:N}", ButtonStyle.Secondary)
            .Build();
        try
        {
            var dm = await member.CreateDMChannelAsync();
            await dm.SendMessageAsync($"You’re invited to **{Format.Sanitize(groupName.Trim())}** in **{Format.Sanitize(guildName)}**.",
                components: buttons, allowedMentions: AllowedMentions.None, options: new RequestOptions { Timeout = 10000 });
            return true;
        }
        catch (HttpException)
        {
            return false;
        }
        catch (TimeoutException)
        {
            return false;
        }
    }
}

/// <summary>Sends group invitations that waited for the member's do-not-disturb to end.</summary>
internal sealed class HeldGroupInviteSender(DiscordSocketClient discord) : HappyMix.Application.Abstractions.Quiet.IHeldMessageSender
{
    public string Kind => HappyMix.Application.Quiet.HeldKinds.GroupInvite;

    public async Task<HappyMix.Application.Abstractions.Quiet.HeldDelivery> SendAsync(HappyMix.Application.Abstractions.Quiet.HeldMessage message,
        CancellationToken cancellationToken)
    {
        if (discord.ConnectionState != ConnectionState.Connected)
            return HappyMix.Application.Abstractions.Quiet.HeldDelivery.RetryLater;
        if (System.Text.Json.JsonSerializer.Deserialize<HappyMix.Application.Quiet.HeldGroupInvite>(message.Payload, HappyMix.Application.Quiet.HeldKinds.Json) is not { } invite
            || await discord.Rest.GetUserAsync(invite.UserId, new RequestOptions { CancelToken = cancellationToken }) is not { } user)
            return HappyMix.Application.Abstractions.Quiet.HeldDelivery.Dropped;
        return await GroupInviteMessages.SendNowAsync(user, invite.GuildId, invite.GuildName, invite.GroupName, invite.Token)
            ? HappyMix.Application.Abstractions.Quiet.HeldDelivery.Sent : HappyMix.Application.Abstractions.Quiet.HeldDelivery.Dropped;
    }
}
