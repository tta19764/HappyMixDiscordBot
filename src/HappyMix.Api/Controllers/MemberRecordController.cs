using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Activity;
using HappyMix.Application.Inventory;
using HappyMix.Application.Live;
using HappyMix.Application.Stats;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace HappyMix.Api.Controllers;

/// <param name="Shown">Its stats are shown to the member's groups while they share stats.</param>
/// <param name="DotaId">The account's number on OpenDota.</param>
public sealed record SteamRecord(string SteamId, string? Label, bool Main, bool Verified, bool Shown, DateTimeOffset LinkedAt, DateTimeOffset? ImportedAt, long? DotaId);

public sealed record RiotRecord(string RiotId, string Region, bool Main, bool Shown, DateTimeOffset LinkedAt);

/// <param name="Account">The account's name as the member knows it.</param>
/// <param name="HasNumbers">There are numbers to show, maybe from an earlier read.</param>
public sealed record StatsRecord(StatsGame Game, string? Account, StatsStatus Status, bool HasNumbers, DateTimeOffset TriedAt, DateTimeOffset? SucceededAt, string? Reason);

public sealed record PlayRecord(string Game, string Source, DateTimeOffset StartedAt, DateTimeOffset? EndedAt);

/// <param name="Role">organizer, member, invited or asked.</param>
public sealed record GroupRecord(Guid Id, string Name, string Role, bool TellsPlay, bool HearsPlay);

/// <param name="Start">Like 19:00. The same start and end mean the whole day.</param>
public sealed record HoursRecord(DayOfWeek Day, string Start, string End, string TimeZone, bool Maybe);

public sealed record DatesRecord(DateTimeOffset Start, DateTimeOffset End, bool Maybe);

/// <param name="QuietDays">Weekly do-not-disturb entries; <paramref name="QuietDates"/>: single dates.</param>
/// <param name="Held">Messages waiting for do-not-disturb to end.</param>
public sealed record AvailabilityRecord(IReadOnlyList<HoursRecord> Weekly, IReadOnlyList<DatesRecord> Dates, int QuietDays, int QuietDates, DateTimeOffset? QuietUntil, int Held);

/// <param name="Steady">The habits are regular enough to suggest hours from.</param>
public sealed record VoiceRecord(double Days, double Hours, bool Steady, IReadOnlyList<HoursRecord> Work, DateTimeOffset? SuggestedAt, DateTimeOffset? AnsweredAt);

public sealed record ActivitySum(long VoiceSeconds, long MutedSeconds, int Messages);

public sealed record ActivityRecord(ActivitySum? Month, ActivitySum? AllTime, DateTimeOffset? LastSeen, DateTimeOffset? VoiceFrom, DateTimeOffset? VoiceUntil);

public sealed record BetRecord(string Team, string Match, long Amount, DateTimeOffset At);

public sealed record InventoryRecord(string SteamId, InventoryGame Game, InventoryStatus Status, int Items, DateTimeOffset CheckedAt);

/// <param name="Currency">Prices are shown to the member in it.</param>
public sealed record PropertyRecord(long Coins, IReadOnlyList<BetRecord> Bets, bool SharesValue, InventoryCurrency Currency, IReadOnlyList<InventoryRecord> Inventories);

/// <param name="Newcomer">Where they stand in the join queue: pending, regular, temporary or left.</param>
/// <param name="NewcomerError">Why they couldn't be removed.</param>
public sealed record StandingRecord(string? Newcomer, DateTimeOffset? QueuedAt, DateTimeOffset? RemovedAt, string? NewcomerError, DateTimeOffset? RegularSince);

/// <summary>Everything kept about one member of the server, for finding out why something doesn't show.</summary>
/// <param name="KeptUnder">The server's data of linked accounts is kept under this one.</param>
/// <param name="SyncedAt">When their name and picture were last read; null when they never signed in on the dashboard.</param>
/// <param name="DiscordSteam">The Steam account connected to their Discord account.</param>
/// <param name="CanChange">The reader may change the member's choices: only the bot's owners.</param>
public sealed record MemberRecord(ulong UserId, MemberOnDiscord Discord, IReadOnlyList<ulong> LinkedAccounts, ulong KeptUnder, DateTimeOffset? SyncedAt, string? DiscordSteam,
    MemberChoices Choices, IReadOnlyList<string> HiddenGames, int Games, IReadOnlyList<SteamRecord> Steam, IReadOnlyList<RiotRecord> Riot, IReadOnlyList<StatsRecord> Stats, int SavedMatches,
    IReadOnlyList<PlayRecord> Played, IReadOnlyList<GroupRecord> Groups, StandingRecord Standing, AvailabilityRecord Availability, VoiceRecord Voice, ActivityRecord Activity,
    PropertyRecord Property, bool CanChange);

public sealed record InventoryChoice(InventoryCurrency Currency, bool SharesValue);

/// <summary>One member's page for administrators.</summary>
[Route("api/v1/servers/{guildId}/settings/members/{memberId}")]
[ServerMember(Administrator = true)]
public sealed partial class MemberRecordController(ISender sender, IDashboardDiscord discord, IServerAdministration administration, IInventoryStore inventory, IConfiguration configuration,
    ILogger<MemberRecordController> logger) : ApiController
{
    [HttpGet(Name = "getMemberRecord")]
    public async Task<ActionResult<MemberRecord>> Get(ulong guildId, ulong memberId, CancellationToken cancellationToken)
    {
        if (!(await discord.PeopleAsync(guildId, cancellationToken)).ContainsKey(memberId))
            return ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status404NotFound, "no-such-member");
        var kept = (await sender.Send(new GetMemberDebugQuery(guildId, memberId), cancellationToken)).Value;
        var status = (await discord.StatusesAsync(guildId, cancellationToken)).Members.GetValueOrDefault(memberId);
        var names = kept.Steam.ToDictionary(account => account.SteamId, account => account.Label ?? account.SteamId);
        foreach (var account in kept.Riot)
            names[account.Puuid] = account.RiotId;
        return new MemberRecord(memberId, await administration.MemberAsync(guildId, memberId, cancellationToken), kept.LinkedAccounts, kept.Member, kept.Profile?.SyncedAt,
            kept.Profile?.Steam?.Name, MemberChoicesController.Row(kept.Settings, status), kept.Settings.Play.HiddenGames.ToArray(), kept.PlayerGames,
            kept.Steam.Select(account => new SteamRecord(account.SteamId, account.Label, account.IsMain, account.Verified, account.ShowStats, account.LinkedAt, account.ImportedAt,
                GameStats.DotaAccountId(account.SteamId))).ToArray(),
            kept.Riot.Select(account => new RiotRecord(account.RiotId, account.Region, account.IsMain, account.ShowStats, account.LinkedAt)).ToArray(),
            kept.Cards.OrderBy(card => card.Game).ThenBy(card => card.SteamId, StringComparer.Ordinal).Select(card => new StatsRecord(card.Game,
                card.SteamId is null ? null : names.GetValueOrDefault(card.SteamId, card.SteamId), card.Status, card.Payload is not null, card.FetchedAt, card.SucceededAt, card.Reason)).ToArray(),
            kept.SavedMatches90Days, kept.RecentPlay.Select(session => new PlayRecord(session.Game, session.Source, session.StartedAt, session.EndedAt)).ToArray(),
            kept.Groups.Select(group => new GroupRecord(group.Id, group.Name, group.Role, group.LiveShare, group.LiveNotify)).ToArray(),
            new(kept.Newcomer?.Status.ToString().ToLowerInvariant(), kept.Newcomer?.JoinedAt, kept.Newcomer?.RemovedAt, kept.Newcomer?.Error, kept.Regular?.MarkedAt),
            new(kept.Weekly.OrderBy(hours => ((int)hours.Day + 6) % 7).ThenBy(hours => hours.Start).Select(hours => new HoursRecord(hours.Day, Clock(hours.Start), Clock(hours.End), hours.TimeZone, hours.Tentative)).ToArray(),
                kept.Dates.OrderBy(window => window.Start).Take(10).Select(window => new DatesRecord(window.Start, window.End, window.Tentative)).ToArray(),
                kept.Quiet.Weekly.Count, kept.Quiet.Dates.Count, kept.Settings.QuietUntil, kept.HeldMessages),
            new(Math.Floor(kept.Voice.Days), Math.Round(kept.Voice.Hours, 1), kept.Voice.Consistent,
                kept.WorkHours.Select(work => new HoursRecord(work.Day, Clock(work.Start), Clock(work.End), work.TimeZone, false)).ToArray(), kept.Suggestion?.SuggestedAt, kept.Suggestion?.DismissedAt),
            new(Sum(kept.Activity30Days), Sum(kept.ActivityAll), kept.ActivityAll?.LastSeen, kept.LastVoice?.Joined, kept.LastVoice?.Seen),
            new(kept.Coins, kept.OpenBets.Select(bet => new BetRecord(bet.TeamName, bet.MatchName, bet.Amount, bet.At)).ToArray(), kept.InventoryShared,
                await inventory.CurrencyAsync(memberId, cancellationToken),
                kept.InventoryScans.Select(scan => new InventoryRecord(scan.SteamId, scan.Game, scan.Status, scan.ItemCount, scan.CheckedAt)).ToArray()),
            NewSiteAccess.IsOwner(User, configuration));
    }

    /// <summary>The currency a member sees prices in, and whether others see what their inventory is worth.</summary>
    [HttpPut("inventory", Name = "setMemberInventory")]
    [BotOwner]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Inventory(ulong guildId, ulong memberId, InventoryChoice input, CancellationToken cancellationToken)
    {
        if ((await discord.PeopleAsync(guildId, cancellationToken)).GetValueOrDefault(memberId) is not { InServer: true, IsBot: false })
            return ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status404NotFound, "no-such-member");
        await sender.Send(new SetInventoryCurrencyCommand(memberId, input.Currency), cancellationToken);
        await sender.Send(new SetInventorySharingCommand(memberId, input.SharesValue), cancellationToken);
        LogChange(UserId, memberId, guildId, input);
        return NoContent();
    }

    private static string Clock(TimeOnly time) => time.ToString("HH:mm", CultureInfo.InvariantCulture);

    private static ActivitySum? Sum(HappyMix.Application.Abstractions.Activity.ActivityTotal? total) => total is null ? null : new(total.VoiceSeconds, total.MutedSeconds, total.Messages);

    [LoggerMessage(Level = LogLevel.Information, Message = "Bot owner {OwnerId} changed member {UserId}'s inventory settings on server {GuildId}: {Change}")]
    private partial void LogChange(ulong ownerId, ulong userId, ulong guildId, object change);
}
