using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Coins;
using HappyMix.Application.Roles;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <summary>What activity and a weekly title pay, and how much of today's is counted.</summary>
public sealed record CoinEarning(int VoicePerHour, int PerMessage, int MessagesPerDay, long VoiceSecondsToday, int MessagesToday,
    int WeeklyTitle);

public enum AppealState { Possible, Open, Overturned, Upheld, Split }

/// <param name="Note">The reason, the series, the sound or the title's category; for a rented role its name.</param>
/// <param name="By">Who gave the penalty.</param>
/// <param name="Appeal">Null when it isn't a penalty, or can't be appealed any more.</param>
public sealed record CoinLine(long Id, ulong UserId, long Amount, string Kind, string? Note, ulong? By, DateTimeOffset At, AppealState? Appeal);

/// <param name="PaidUntil">The next hour is paid then.</param>
public sealed record MyRental(long Id, DateTimeOffset Started, DateTimeOffset PaidUntil);

/// <param name="Name">Null when the role is gone from Discord.</param>
/// <param name="CanGive">False when HappyMix may not give the role now.</param>
/// <param name="Renters">Members who rent it now.</param>
/// <param name="Look">How the dashboard dresses it.</param>
public sealed record ShopShelf(ulong RoleId, string? Name, string? Color, string? Look, int PricePerHour, bool CanGive, int Renters, MyRental? Mine);

public enum BetState { Open, Won, Lost, Refunded }

/// <param name="Payout">What came back; for an open bet, what would if the team wins as things stand.</param>
/// <param name="Pays">The bookmakers' coefficient it was placed at; null when the winners share what was staked.</param>
public sealed record MyBet(long Id, string Match, string Team, long Amount, DateTimeOffset At, DateTimeOffset? BeginsAt, BetState State, long? Payout, decimal? Pays);

/// <param name="Place">In the week's leaderboard; null for those who earned nothing.</param>
/// <param name="AppealDays">Days in which a penalty can be appealed.</param>
public sealed record CoinsPage(bool Enabled, long Balance, long EarnedWeek, long SpentWeek, int? Place, CoinEarning Earning, int AppealDays,
    IReadOnlyList<CoinLine> History, IReadOnlyList<ShopShelf> Shop, IReadOnlyList<MyBet> Bets);

public enum CoinPeriod { Week, All }

public sealed record CoinPlace(ulong UserId, long Coins);

/// <param name="ChannelId">Where penalties are posted; null when nowhere.</param>
public sealed record CoinPenalties(ulong? ChannelId, IReadOnlyList<CoinLine> Penalties);

public sealed record RentInput(ulong RoleId);

public sealed record AppealInput(long EntryId);

public sealed record PenaltyInput(ulong UserId, [Range(1, CoinRules.MaxPenalty)] long Amount, [Required, MaxLength(CoinRules.MaxReason)] string Reason);

/// <param name="Taken">Less than asked when the member had less.</param>
public sealed record PenaltyGiven(long Taken, bool Posted);

/// <summary>Coins: one's own balance and history, roles to rent, bets, the leaderboard and penalties.</summary>
[Route("api/v1/servers/{guildId}/coins")]
[ServerMember]
public sealed class CoinsController(ISender sender, ICoinStore store, IDashboardDiscord discord, TimeProvider clock) : ApiController
{
    private const int HistoryShown = 200, PlacesShown = 50;

    [HttpGet("", Name = "getCoins")]
    public async Task<ActionResult<CoinsPage>> Get(ulong guildId, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        var week = now.AddDays(-7);
        var mine = (await sender.Send(new GetCoinsQuery(guildId, UserId), cancellationToken)).Value;
        var settings = mine.Settings;
        var history = await store.HistoryAsync(guildId, UserId, null, HistoryShown, cancellationToken);
        var appeals = await AppealsAsync(guildId, cancellationToken);
        var roles = (await discord.PlacesAsync(guildId, cancellationToken)).Roles.ToDictionary(role => role.Id);
        var ranked = await RankedAsync(guildId, CoinPeriod.Week, week, cancellationToken);
        var today = (await store.ActivityAsync(guildId, DateOnly.FromDateTime(now.UtcDateTime), cancellationToken)).FirstOrDefault(row => row.UserId == UserId);
        var renters = (await store.RentalsAsync(guildId, true, cancellationToken)).ToLookup(rental => rental.RoleId);
        var pools = (await store.BetsAsync(guildId, true, cancellationToken)).ToLookup(bet => (bet.Game, bet.MatchId));
        // A role taken out of the shop stays in the list while one still rents it.
        var shelves = mine.Shop.Concat(mine.Rentals.Where(rental => mine.Shop.All(role => role.RoleId != rental.RoleId))
            .Select(rental => new ShopRole(rental.RoleId, rental.PricePerHour)));
        var looks = (await sender.Send(new GetRoleLooksQuery(guildId), cancellationToken)).Value;
        int place = ranked.FindIndex(row => row.UserId == UserId);
        return new CoinsPage(settings.Enabled, mine.Balance, ranked.Find(row => row.UserId == UserId)?.Coins ?? 0,
            -history.Where(entry => entry.At >= week && entry.Amount < 0).Sum(entry => entry.Amount), place < 0 ? null : place + 1,
            new CoinEarning(settings.VoicePerHour, settings.PerMessage, settings.MessagesPerDay, today?.VoiceSeconds ?? 0, Math.Min(today?.Messages ?? 0, settings.MessagesPerDay),
                settings.WeeklyTitle),
            settings.AppealDays,
            history.Select(entry => Line(entry, appeals, settings, now, entry.Kind == "rent" && ulong.TryParse(entry.Note, CultureInfo.InvariantCulture, out ulong role)
                ? roles.GetValueOrDefault(role)?.Name : entry.Note)).ToArray(),
            shelves.Select(item => new ShopShelf(item.RoleId, roles.GetValueOrDefault(item.RoleId)?.Name, roles.GetValueOrDefault(item.RoleId)?.Color, looks.GetValueOrDefault(item.RoleId), item.PricePerHour,
                roles.GetValueOrDefault(item.RoleId)?.CanGive == true, renters[item.RoleId].Count(),
                mine.Rentals.FirstOrDefault(rental => rental.RoleId == item.RoleId) is { } rental ? new MyRental(rental.Id, rental.Started, rental.PaidUntil) : null)).ToArray(),
            mine.Bets.Select(bet => Bet(bet, pools[(bet.Game, bet.MatchId)])).ToArray());
    }

    /// <summary>Who earned the most in seven days, or has the most.</summary>
    [HttpGet("board", Name = "getCoinBoard")]
    public async Task<ActionResult<IReadOnlyList<CoinPlace>>> Board(ulong guildId, CoinPeriod period, CancellationToken cancellationToken) =>
        (await RankedAsync(guildId, period, clock.GetUtcNow().AddDays(-7), cancellationToken)).Take(PlacesShown).ToArray();

    /// <summary>Rents a role: the first hour is paid now and the role is given at once.</summary>
    [HttpPost("rentals", Name = "rentRole")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Rent(ulong guildId, RentInput input, CancellationToken cancellationToken)
    {
        var cantGive = new ErrorDescriptor("Coins.CantGive", "Coins_CantGive");
        if ((await discord.PlacesAsync(guildId, cancellationToken)).Roles.FirstOrDefault(role => role.Id == input.RoleId) is { CanGive: false })
            return Refused(cantGive);
        var rented = await sender.Send(new RentRoleCommand(guildId, UserId, input.RoleId), cancellationToken);
        if (rented.IsFailure)
            return Refused(rented.Error);
        if (await discord.ChangeRentedRoleAsync(rented.Value, true))
            return NoContent();
        // It is paid already, so giving the coins back isn't stopped by a closed page.
        await sender.Send(new StopRentalCommand(guildId, UserId, rented.Value.Id), CancellationToken.None);
        await store.AddAsync(guildId, UserId, rented.Value.PricePerHour, "rent", rented.Value.RoleId.ToString(CultureInfo.InvariantCulture), null, clock.GetUtcNow(), true,
            CancellationToken.None);
        return Refused(cantGive);
    }

    /// <summary>Stops renting; the hour already paid isn't given back.</summary>
    [HttpDelete("rentals/{rentalId:long}", Name = "stopRental")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Stop(ulong guildId, long rentalId, CancellationToken cancellationToken)
    {
        var stopped = await sender.Send(new StopRentalCommand(guildId, UserId, rentalId), cancellationToken);
        if (stopped.IsFailure)
            return Refused(stopped.Error);
        await discord.ChangeRentedRoleAsync(stopped.Value, false);
        return NoContent();
    }

    /// <summary>Asks the other administrators to vote on one's own penalty.</summary>
    [HttpPost("appeals", Name = "appealPenalty")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Appeal(ulong guildId, AppealInput input, CancellationToken cancellationToken) =>
        await discord.AppealPenaltyAsync(guildId, UserId, input.EntryId, $"{Request.Scheme}://{Request.Host}", cancellationToken) is { IsFailure: true } refused
            ? Refused(refused.Error) : NoContent();

    /// <summary>The newest penalties of everyone.</summary>
    [HttpGet("penalties", Name = "getPenalties")]
    [ServerMember(Administrator = true)]
    public async Task<ActionResult<CoinPenalties>> Penalties(ulong guildId, CancellationToken cancellationToken)
    {
        var settings = await store.GetSettingsAsync(guildId, cancellationToken);
        var appeals = await AppealsAsync(guildId, cancellationToken);
        return new CoinPenalties(settings.PenaltyChannelId == 0 ? null : settings.PenaltyChannelId,
            (await store.HistoryAsync(guildId, null, "penalty", 50, cancellationToken)).Select(entry => Line(entry, appeals, settings, clock.GetUtcNow(), entry.Note)).ToArray());
    }

    /// <summary>Takes coins from a member for a reason, never more than they have, and posts it to the penalty channel.</summary>
    [HttpPost("penalties", Name = "givePenalty")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<PenaltyGiven>> Penalize(ulong guildId, PenaltyInput input, CancellationToken cancellationToken)
    {
        if ((await discord.PeopleAsync(guildId, cancellationToken)).GetValueOrDefault(input.UserId) is not { InServer: true, IsBot: false })
            return Refused(new ErrorDescriptor("Coins.PickMember", "Coins_PickMember"));
        var given = await sender.Send(new PenalizeCommand(guildId, input.UserId, input.Amount, input.Reason, UserId), cancellationToken);
        if (given.IsFailure)
            return Refused(given.Error);
        return new PenaltyGiven(given.Value.Taken, await discord.PostPenaltyAsync(guildId, input.UserId, given.Value, input.Reason.Trim(), UserId, cancellationToken));
    }

    private async Task<List<CoinPlace>> RankedAsync(ulong guildId, CoinPeriod period, DateTimeOffset since, CancellationToken cancellationToken)
    {
        var people = await discord.RankedPeopleAsync(guildId, cancellationToken);
        return (await store.TotalsAsync(guildId, since, cancellationToken)).Where(total => people.Contains(total.UserId))
            .Select(total => new CoinPlace(total.UserId, period == CoinPeriod.Week ? total.Earned : total.Balance)).Where(row => row.Coins > 0)
            .OrderByDescending(row => row.Coins).ThenBy(row => row.UserId).ToList();
    }

    private async Task<Dictionary<long, CoinAppeal>> AppealsAsync(ulong guildId, CancellationToken cancellationToken) =>
        (await store.AppealsAsync(guildId, cancellationToken)).DistinctBy(appeal => appeal.EntryId).ToDictionary(appeal => appeal.EntryId);

    private CoinLine Line(CoinEntry entry, Dictionary<long, CoinAppeal> appeals, CoinSettings settings, DateTimeOffset now, string? note)
    {
        AppealState? state = appeals.GetValueOrDefault(entry.Id) is { } appeal
            ? appeal.Outcome switch
            {
                AppealOutcome.Overturned => AppealState.Overturned,
                AppealOutcome.Upheld => AppealState.Upheld,
                AppealOutcome.Split => AppealState.Split,
                _ => AppealState.Open
            }
            : settings.Enabled && AppealRules.CanAppeal(entry, UserId, settings.AppealDays, now) ? AppealState.Possible : null;
        return new CoinLine(entry.Id, entry.UserId, entry.Amount, entry.Kind, note, entry.By, entry.At, state);
    }

    private static MyBet Bet(CoinBet bet, IEnumerable<CoinBet> pool) => new(bet.Id, bet.MatchName, bet.TeamName, bet.Amount, bet.At, bet.BeginAt,
        bet.Payout is not { } payout ? BetState.Open : payout > bet.Amount ? BetState.Won : payout == bet.Amount ? BetState.Refunded : BetState.Lost,
        bet.Payout ?? CoinRules.Payouts(pool.ToArray(), bet.TeamId).GetValueOrDefault(bet.Id, bet.Amount), bet.Pays);
}
