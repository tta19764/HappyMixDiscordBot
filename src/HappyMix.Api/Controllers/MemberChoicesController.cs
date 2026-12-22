using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Live;
using HappyMix.Application.Players;
using HappyMix.Application.Stats;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace HappyMix.Api.Controllers;

/// <summary>Why a game that Discord shows isn't recorded.</summary>
public enum NotRecorded { TurnedOff, DiscordOff, Hidden, Unknown }

public sealed record RecordedGame(string Name, bool FromSteam, bool FromDiscord, DateTimeOffset Since, DateTimeOffset Seen);

/// <summary>One member's own choices, and what Discord and HappyMix see of their games now.</summary>
/// <param name="HiddenGames">How many games they asked not to count.</param>
/// <param name="TellsGroups">Groups that see what they play; <paramref name="HearsGroups"/>: groups they get messages from.</param>
/// <param name="Problem">Set when Discord shows a game that HappyMix doesn't record.</param>
public sealed record MemberChoices(ulong UserId, bool ShowsPlay, bool UsesSteam, bool UsesDiscord, int HiddenGames, bool SharesStats, int SteamAccounts,
    bool SteamVerified, int TellsGroups, int HearsGroups, DateTimeOffset? QuietUntil, RecordedGame? Recorded, IReadOnlyList<string> DiscordShows, NotRecorded? Problem);

/// <param name="CanChange">Only the bot's owners may change someone's choices.</param>
/// <param name="ReadsStatuses">HappyMix is allowed to read Discord statuses here.</param>
public sealed record MemberChoicesList(IReadOnlyList<MemberChoices> Members, bool CanChange, bool ReadsStatuses);

public sealed record PlayChoice(bool ShowsPlay, bool UsesSteam, bool UsesDiscord);

public sealed record StatsChoice(bool Shares);

/// <summary>Members' personal settings, for administrators finding out why something doesn't show.</summary>
[Route("api/v1/servers/{guildId}/settings/members")]
[ServerMember(Administrator = true)]
public sealed partial class MemberChoicesController(ISender sender, IDashboardDiscord discord, IConfiguration configuration, ILogger<MemberChoicesController> logger)
    : ApiController
{
    [HttpGet(Name = "getMemberChoices")]
    public async Task<ActionResult<MemberChoicesList>> List(ulong guildId, CancellationToken cancellationToken)
    {
        var people = (await discord.PeopleAsync(guildId, cancellationToken)).Values.Where(person => person is { InServer: true, IsBot: false }).Select(person => person.Id).ToArray();
        var statuses = await discord.StatusesAsync(guildId, cancellationToken);
        return Answer(await sender.Send(new GetMemberSettingsQuery(guildId, people), cancellationToken), members => new MemberChoicesList(
            members.Select(member => Row(member, statuses.Members.GetValueOrDefault(member.UserId))).ToArray(), IsOwner, statuses.Read));
    }

    /// <summary>What a member shows of their play, and from where.</summary>
    [HttpPut("{memberId}/play", Name = "setMemberPlay")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Play(ulong guildId, ulong memberId, PlayChoice input, CancellationToken cancellationToken)
    {
        if (await RefusalAsync(guildId, memberId, cancellationToken) is { } refusal)
            return refusal;
        var saved = await sender.Send(new SetPlaySettingsCommand(memberId, input.ShowsPlay, input.UsesSteam, input.UsesDiscord), cancellationToken);
        LogChange(UserId, memberId, guildId, input);
        return saved.IsSuccess ? NoContent() : Refused(saved.Error);
    }

    /// <summary>A member's game stats sharing. Turning it off also deletes their saved stats.</summary>
    [HttpPut("{memberId}/stats", Name = "setMemberStats")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Stats(ulong guildId, ulong memberId, StatsChoice input, CancellationToken cancellationToken)
    {
        if (await RefusalAsync(guildId, memberId, cancellationToken) is { } refusal)
            return refusal;
        var saved = await sender.Send(new SetStatsSharingCommand(memberId, input.Shares, guildId), cancellationToken);
        LogChange(UserId, memberId, guildId, input);
        return saved.IsSuccess ? NoContent() : Refused(saved.Error);
    }

    private bool IsOwner => NewSiteAccess.IsOwner(User, configuration);

    private async Task<ObjectResult?> RefusalAsync(ulong guildId, ulong memberId, CancellationToken cancellationToken)
    {
        if (!IsOwner)
            return ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status403Forbidden, "not-the-bots-owner");
        return (await discord.PeopleAsync(guildId, cancellationToken)).GetValueOrDefault(memberId) is { InServer: true, IsBot: false } ? null
            : ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status404NotFound, "no-such-member");
    }

    internal static MemberChoices Row(MemberSettings member, MemberStatus? status)
    {
        var play = member.Play;
        NotRecorded? problem = status?.Game is not { } game || member.Now is not null ? null
            : !play.Share ? NotRecorded.TurnedOff : !play.UseDiscord ? NotRecorded.DiscordOff
            : play.HiddenGames.Contains(GameKeys.Normalize(game)) ? NotRecorded.Hidden : NotRecorded.Unknown;
        return new(member.UserId, play.Share, play.UseSteam, play.UseDiscord, play.HiddenGames.Count, member.SharesStats, member.SteamAccounts, member.SteamVerified,
            member.TellsGroups, member.NotifiedGroups, member.QuietUntil, member.Now is { } now ? new(now.Game, now.Sources.HasFlag(PlaySources.Steam),
                now.Sources.HasFlag(PlaySources.Discord), now.Started, now.Seen) : null, status?.Shows ?? [], problem);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Bot owner {OwnerId} changed member {UserId}'s settings on server {GuildId}: {Change}")]
    private partial void LogChange(ulong ownerId, ulong userId, ulong guildId, object change);
}
