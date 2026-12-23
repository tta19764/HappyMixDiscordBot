using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Esports;
using HappyMix.Domain.Abstractions;
using HappyMix.Domain.Esports;

namespace HappyMix.Application.Coins;

public static class CoinRules
{
    public const int MaxRate = 1000, MaxMessagesPerDay = 500, MaxPrice = 100_000, MaxPenalty = 1_000_000, MaxReason = 300, MaxBet = 1_000_000;
    public static readonly TimeSpan RentHour = TimeSpan.FromHours(1);

    /// <summary>
    /// How long after its start a series may stay unfinished (not started, running or postponed) before its bets are
    /// refunded: the provider sometimes never closes a series, which would hold the stakes for good.
    /// </summary>
    public static readonly TimeSpan SettleTimeout = TimeSpan.FromDays(3);

    /// <summary>The most extra votes one member can buy in a coin vote, on top of their own.</summary>
    public const int MaxExtraVotes = 5;

    /// <summary>
    /// What the first extra vote costs on a server: five hours in voice at its rate (50 coins by default), at least 10.
    /// Tied to the server's own rate so it stays the same effort when an administrator changes what activity pays.
    /// </summary>
    public static long VotePrice(CoinSettings settings) => Math.Max(10, 5L * settings.VoicePerHour);

    /// <summary>
    /// Quadratic price: n extra votes cost price × n² in all (50, 200, 450, 800, 1250 by default), so each one costs more
    /// than the last and a rich member can't simply buy a vote. Going from <paramref name="from"/> to <paramref name="to"/>
    /// costs the difference. The coins are spent, not given to anyone, which also takes coins out of the economy.
    /// </summary>
    /// <summary>
    /// The series to check this run: up to <paramref name="max"/>, starting at a place that moves on every 5 minutes, so series
    /// that can't be settled yet (still running, or a provider error) never keep newer ones waiting.
    /// </summary>
    public static IReadOnlyList<T> InTurn<T>(IReadOnlyList<T> due, int max, DateTimeOffset now)
    {
        if (due.Count <= max)
            return due;
        int start = (int)(now.ToUnixTimeSeconds() / 300 % due.Count);
        return Enumerable.Range(0, max).Select(index => due[(start + index) % due.Count]).ToArray();
    }

    public static long ExtraVotesCost(long price, int from, int to) => price * ((long)to * to - (long)from * from);

    /// <summary>Bets close this long before a series starts.</summary>
    public static readonly TimeSpan BetsClose = TimeSpan.Zero;

    /// <summary>Coins for a day's activity: whole hours' worth of voice (by the minute) plus messages up to the daily number.</summary>
    public static long Earned(CoinSettings settings, CoinActivity activity) =>
        activity.VoiceSeconds * settings.VoicePerHour / 3600 + (long)Math.Min(activity.Messages, settings.MessagesPerDay) * settings.PerMessage;

    /// <summary>
    /// What each bet on a finished series pays: everything staked is shared by those who backed the winner, in proportion to
    /// their stakes (rounded down). With no winner, nobody on the winning side or nobody on the losing side, every stake comes back.
    /// Bets at a bookmaker's coefficient stand apart: the server pays them, whatever the others did.
    /// </summary>
    public static IReadOnlyDictionary<long, long> Payouts(IReadOnlyCollection<CoinBet> bets, long? winnerId)
    {
        var shared = bets.Where(bet => bet.Pays is null).ToArray();
        long pool = shared.Sum(bet => bet.Amount), backed = shared.Where(bet => bet.TeamId == winnerId).Sum(bet => bet.Amount);
        bool back = backed == 0 || backed == pool;
        return bets.ToDictionary(bet => bet.Id, bet => winnerId is null || bet.Pays is null && back ? bet.Amount
            : bet.TeamId != winnerId ? 0L : (long)(bet.Pays is { } pays ? bet.Amount * pays : (decimal)bet.Amount * pool / backed));
    }

    /// <summary>
    /// A team's coefficient: what each coin staked on it pays back if it wins, everything staked on the series divided by
    /// what is staked on that team. It changes as bets come in; null while nobody has backed the team. Bets at a bookmaker's
    /// coefficient keep it, so with those it is the average, of everyone or of <paramref name="userId"/>.
    /// </summary>
    public static decimal? Odds(IEnumerable<CoinBet> bets, long teamId, ulong? userId = null)
    {
        var all = bets as IReadOnlyCollection<CoinBet> ?? bets.ToArray();
        long pool = all.Where(bet => bet.Pays is null).Sum(bet => bet.Amount), shares = all.Where(bet => bet.Pays is null && bet.TeamId == teamId).Sum(bet => bet.Amount);
        var backers = all.Where(bet => bet.TeamId == teamId && (userId is null || bet.UserId == userId)).ToArray();
        long backed = backers.Sum(bet => bet.Amount);
        return backed == 0 ? null : backers.Sum(bet => bet.Amount * (bet.Pays ?? (decimal)pool / shares)) / backed;
    }

    /// <summary>A coefficient as people read it, "×1.85", or a dash while nobody has backed the team.</summary>
    public static string FormatOdds(decimal? odds) =>
        odds is { } value ? "×" + value.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture) : "—";
}

/// <summary>What the Coins page shows a member.</summary>
public sealed record CoinsOverview(CoinSettings Settings, long Balance, IReadOnlyList<CoinEntry> History, IReadOnlyList<ShopRole> Shop,
    IReadOnlyList<RoleRental> Rentals, IReadOnlyList<CoinBet> Bets);

public sealed record GetCoinsQuery(ulong GuildId, ulong UserId) : IQuery<CoinsOverview>;

/// <summary>Balances and what everyone earned since <paramref name="Since"/>, for the leaderboard.</summary>
public sealed record GetCoinTotalsQuery(ulong GuildId, DateTimeOffset Since) : IQuery<IReadOnlyList<CoinTotal>>;

public sealed record GetCoinHistoryQuery(ulong GuildId, ulong? UserId, string? Kind, int Limit = 50) : IQuery<IReadOnlyList<CoinEntry>>;

public sealed record SaveCoinSettingsCommand(CoinSettings Settings) : ICommand<CoinSettings>;

/// <summary>Roles members can rent, with their prices.</summary>
public sealed record GetShopQuery(ulong GuildId) : IQuery<IReadOnlyList<ShopRole>>;

public sealed record SetShopRoleCommand(ulong GuildId, ulong RoleId, int PricePerHour) : ICommand;

/// <summary>An administrator takes coins from a member for a reason; the balance may go below zero. Returns the new balance.</summary>
/// <summary>A penalty never takes the balance below 0: it takes what the member has, up to the amount.</summary>
public sealed record PenalizeCommand(ulong GuildId, ulong UserId, long Amount, string Reason, ulong By) : ICommand<CoinPenalty>;

/// <summary>What a penalty actually took (at most the balance) and the balance after it.</summary>
public sealed record CoinPenalty(long Taken, long Balance);

/// <summary>Rents a shop role: the first hour is paid now. Returns the rental, for the caller to give the role.</summary>
public sealed record RentRoleCommand(ulong GuildId, ulong UserId, ulong RoleId) : ICommand<RoleRental>;

/// <summary>Ends a member's own rental; the hour already paid isn't given back. Returns it, for the caller to take the role.</summary>
public sealed record StopRentalCommand(ulong GuildId, ulong UserId, long RentalId) : ICommand<RoleRental>;

/// <summary>Charges every rental whose paid hour is over; returns the ones that ended (out of coins or role left the shop).</summary>
public sealed record ChargeRentalsCommand : ICommand<IReadOnlyList<RoleRental>>;

/// <summary>Pays today's activity (UTC day) to the given members of every server with coins on.</summary>
public sealed record PayActivityCommand(ulong GuildId, IReadOnlyCollection<ulong> People) : ICommand<int>;

/// <summary>A bet on a series that hasn't started; the caller has checked the series is one the server can bet on.</summary>
/// <param name="Pays">The bookmakers' coefficient the member saw; null when they saw none. The bet is refused when it is another one now.</param>
public sealed record PlaceBetCommand(ulong GuildId, ulong UserId, EsportsMatch Match, long TeamId, long Amount, decimal? Pays = null) : ICommand<long>;

/// <summary>The bookmakers' coefficients of a game's upcoming series, when the server uses them.</summary>
public sealed record GetBookmakerLinesQuery(ulong GuildId, Esport Game) : IQuery<IReadOnlyList<BookmakerLine>>;

/// <summary>Pays out bets on series that finished, at most <paramref name="MaxSeries"/> series per run. Returns the settled bets.</summary>
public sealed record SettleBetsCommand(int MaxSeries = 10) : ICommand<IReadOnlyList<CoinBet>>;

/// <summary>
/// Gives bets placed before the bookmakers had a coefficient the one they have now, while the series hasn't started. A member's
/// oldest bets come first; those over the server's limit stay with the members' bets. Returns the bets that got one.
/// </summary>
public sealed record PriceBetsCommand(int MaxSeries = 5) : ICommand<IReadOnlyList<CoinBet>>;

/// <summary>A server's bets on some series, for the Esports page: pools by team and the member's own bets.</summary>
public sealed record GetBetsQuery(ulong GuildId) : IQuery<IReadOnlyList<CoinBet>>;

internal sealed class CoinHandlers(ICoinStore store, IEsportsTeamHistory esports, IClock clock, IBookmakerOdds? bookmakers = null) :
    IQueryHandler<GetCoinsQuery, CoinsOverview>, IQueryHandler<GetCoinTotalsQuery, IReadOnlyList<CoinTotal>>,
    IQueryHandler<GetCoinHistoryQuery, IReadOnlyList<CoinEntry>>, ICommandHandler<SaveCoinSettingsCommand, CoinSettings>,
    ICommandHandler<SetShopRoleCommand>, ICommandHandler<PenalizeCommand, CoinPenalty>, ICommandHandler<RentRoleCommand, RoleRental>,
    ICommandHandler<StopRentalCommand, RoleRental>, ICommandHandler<ChargeRentalsCommand, IReadOnlyList<RoleRental>>,
    ICommandHandler<PayActivityCommand, int>, ICommandHandler<PlaceBetCommand, long>, ICommandHandler<SettleBetsCommand, IReadOnlyList<CoinBet>>,
    ICommandHandler<PriceBetsCommand, IReadOnlyList<CoinBet>>,
    IQueryHandler<GetBetsQuery, IReadOnlyList<CoinBet>>, IQueryHandler<GetShopQuery, IReadOnlyList<ShopRole>>, IQueryHandler<GetBookmakerLinesQuery, IReadOnlyList<BookmakerLine>>
{
    private static readonly ErrorDescriptor Off = new("Coins.Off", "Coins are off on this server.");
    private static readonly ErrorDescriptor TooPoor = new("Coins.TooPoor", "You don't have enough coins.");
    private static readonly ErrorDescriptor NotInShop = new("Coins.NotInShop", "That role isn't in the shop.");
    private static readonly ErrorDescriptor AlreadyRented = new("Coins.AlreadyRented", "You already rent that role.");
    private static readonly ErrorDescriptor NoRental = new("Coins.NoRental", "That rental has already ended.");
    private static readonly ErrorDescriptor BadAmount = new("Coins.BadAmount", "Enter a number of coins above zero.");
    private static readonly ErrorDescriptor NoReason = new("Coins.NoReason", "Write a reason for the penalty.");
    private static readonly ErrorDescriptor OddsMoved = new("Coins.OddsMoved", "App_Es_OddsMoved");
    private static readonly ErrorDescriptor TooMuch = new("Coins.TooMuch", "App_Es_TooMuch");
    private static readonly ErrorDescriptor BetsClosed = new("Coins.BetsClosed", "Bets on this series are closed.");

    public async Task<Result<CoinsOverview>> Handle(GetCoinsQuery query, CancellationToken cancellationToken)
    {
        var settings = await store.GetSettingsAsync(query.GuildId, cancellationToken);
        var rentals = (await store.RentalsAsync(query.GuildId, true, cancellationToken)).Where(rental => rental.UserId == query.UserId).ToArray();
        var bets = (await store.BetsAsync(query.GuildId, false, cancellationToken)).Where(bet => bet.UserId == query.UserId).Take(20).ToArray();
        return Result.Success(new CoinsOverview(settings, await store.BalanceAsync(query.GuildId, query.UserId, cancellationToken),
            await store.HistoryAsync(query.GuildId, query.UserId, null, 30, cancellationToken), await store.ShopAsync(query.GuildId, cancellationToken),
            rentals, bets));
    }

    public async Task<Result<IReadOnlyList<CoinTotal>>> Handle(GetCoinTotalsQuery query, CancellationToken cancellationToken) =>
        Result.Success(await store.TotalsAsync(query.GuildId, query.Since, cancellationToken));

    public async Task<Result<IReadOnlyList<CoinEntry>>> Handle(GetCoinHistoryQuery query, CancellationToken cancellationToken) =>
        Result.Success(await store.HistoryAsync(query.GuildId, query.UserId, query.Kind, Math.Clamp(query.Limit, 1, 200), cancellationToken));

    public async Task<Result<CoinSettings>> Handle(SaveCoinSettingsCommand command, CancellationToken cancellationToken)
    {
        var settings = command.Settings with
        {
            VoicePerHour = Math.Clamp(command.Settings.VoicePerHour, 0, CoinRules.MaxRate),
            PerMessage = Math.Clamp(command.Settings.PerMessage, 0, CoinRules.MaxRate),
            MessagesPerDay = Math.Clamp(command.Settings.MessagesPerDay, 0, CoinRules.MaxMessagesPerDay),
            AppealDays = Math.Clamp(command.Settings.AppealDays, 1, AppealRules.MaxDays),
            AppealVoteHours = Math.Clamp(command.Settings.AppealVoteHours, 1, AppealRules.MaxVoteHours)
        };
        await store.SaveSettingsAsync(settings, cancellationToken);
        return Result.Success(settings);
    }

    public async Task<Result<IReadOnlyList<ShopRole>>> Handle(GetShopQuery query, CancellationToken cancellationToken) =>
        Result.Success(await store.ShopAsync(query.GuildId, cancellationToken));

    public async Task<Result> Handle(SetShopRoleCommand command, CancellationToken cancellationToken)
    {
        await store.SetShopRoleAsync(command.GuildId, command.RoleId, Math.Clamp(command.PricePerHour, 0, CoinRules.MaxPrice), cancellationToken);
        return Result.Success();
    }

    public async Task<Result<CoinPenalty>> Handle(PenalizeCommand command, CancellationToken cancellationToken)
    {
        string reason = command.Reason.Trim();
        if (command.Amount is <= 0 or > CoinRules.MaxPenalty)
            return Result.Failure<CoinPenalty>(BadAmount);
        if (reason.Length == 0)
            return Result.Failure<CoinPenalty>(NoReason);
        if (reason.Length > CoinRules.MaxReason)
            reason = reason[..CoinRules.MaxReason];
        var (taken, balance) = await store.TakeUpToAsync(command.GuildId, command.UserId, command.Amount, "penalty", reason, command.By, clock.UtcNow,
            cancellationToken);
        return Result.Success(new CoinPenalty(taken, balance));
    }

    public async Task<Result<RoleRental>> Handle(RentRoleCommand command, CancellationToken cancellationToken)
    {
        if (!(await store.GetSettingsAsync(command.GuildId, cancellationToken)).Enabled)
            return Result.Failure<RoleRental>(Off);
        if ((await store.ShopAsync(command.GuildId, cancellationToken)).FirstOrDefault(role => role.RoleId == command.RoleId) is not { } item)
            return Result.Failure<RoleRental>(NotInShop);
        if ((await store.RentalsAsync(command.GuildId, true, cancellationToken)).Any(rental => rental.UserId == command.UserId && rental.RoleId == command.RoleId))
            return Result.Failure<RoleRental>(AlreadyRented);
        var now = clock.UtcNow;
        if (await store.AddAsync(command.GuildId, command.UserId, -item.PricePerHour, "rent", command.RoleId.ToString(System.Globalization.CultureInfo.InvariantCulture),
                null, now, false, cancellationToken) is null)
            return Result.Failure<RoleRental>(TooPoor);
        var rental = new RoleRental(0, command.GuildId, command.UserId, command.RoleId, item.PricePerHour, now, now + CoinRules.RentHour);
        return Result.Success(rental with { Id = await store.StartRentalAsync(rental, cancellationToken) });
    }

    public async Task<Result<RoleRental>> Handle(StopRentalCommand command, CancellationToken cancellationToken)
    {
        if ((await store.RentalsAsync(command.GuildId, true, cancellationToken)).FirstOrDefault(rental => rental.Id == command.RentalId && rental.UserId == command.UserId)
            is not { } rental)
            return Result.Failure<RoleRental>(NoRental);
        await store.EndRentalAsync(rental.Id, clock.UtcNow, cancellationToken);
        return Result.Success(rental with { Ended = clock.UtcNow });
    }

    public async Task<Result<IReadOnlyList<RoleRental>>> Handle(ChargeRentalsCommand command, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var ended = new List<RoleRental>();
        var shops = new Dictionary<ulong, IReadOnlyList<ShopRole>>();
        foreach (var rental in await store.RentalsAsync(null, true, cancellationToken))
        {
            if (rental.PaidUntil > now)
                continue;
            if (!shops.TryGetValue(rental.GuildId, out var shop))
                shops[rental.GuildId] = shop = (await store.GetSettingsAsync(rental.GuildId, cancellationToken)).Enabled
                    ? await store.ShopAsync(rental.GuildId, cancellationToken) : [];
            // The shop's price now; a role taken out of the shop (or coins turned off) ends the rental.
            bool paid = shop.FirstOrDefault(role => role.RoleId == rental.RoleId) is { } item
                && await store.AddAsync(rental.GuildId, rental.UserId, -item.PricePerHour, "rent",
                    rental.RoleId.ToString(System.Globalization.CultureInfo.InvariantCulture), null, now, false, cancellationToken) is not null;
            if (paid)
                await store.SetPaidUntilAsync(rental.Id, rental.PaidUntil + CoinRules.RentHour > now ? rental.PaidUntil + CoinRules.RentHour : now + CoinRules.RentHour,
                    cancellationToken);
            else
            {
                await store.EndRentalAsync(rental.Id, now, cancellationToken);
                ended.Add(rental with { Ended = now });
            }
        }
        return Result.Success<IReadOnlyList<RoleRental>>(ended);
    }

    public async Task<Result<int>> Handle(PayActivityCommand command, CancellationToken cancellationToken)
    {
        var settings = await store.GetSettingsAsync(command.GuildId, cancellationToken);
        if (!settings.Enabled)
            return Result.Success(0);
        var now = clock.UtcNow;
        var people = command.People.ToHashSet();
        int paidCount = 0;
        // Yesterday too, so the last minutes before midnight are paid.
        foreach (var day in new[] { DateOnly.FromDateTime(now.UtcDateTime.AddDays(-1)), DateOnly.FromDateTime(now.UtcDateTime) })
        {
            var paid = await store.PaidAsync(command.GuildId, day, cancellationToken);
            foreach (var activity in await store.ActivityAsync(command.GuildId, day, cancellationToken))
            {
                if (!people.Contains(activity.UserId))
                    continue;
                var before = paid.GetValueOrDefault(activity.UserId) ?? new CoinActivity(activity.UserId, 0, 0);
                if (before == activity)
                    continue;
                long coins = CoinRules.Earned(settings, activity) - CoinRules.Earned(settings, before);
                await store.PayActivityAsync(command.GuildId, day, activity, Math.Max(0, coins), now, cancellationToken);
                if (coins > 0)
                    paidCount++;
            }
        }
        return Result.Success(paidCount);
    }

    public async Task<Result<long>> Handle(PlaceBetCommand command, CancellationToken cancellationToken)
    {
        var settings = await store.GetSettingsAsync(command.GuildId, cancellationToken);
        if (!settings.Enabled)
            return Result.Failure<long>(Off);
        if (command.Amount is <= 0 or > CoinRules.MaxBet)
            return Result.Failure<long>(BadAmount);
        var match = command.Match;
        if (!match.IsScheduled || match.BeginAt is not { } begin || begin - CoinRules.BetsClose <= clock.UtcNow
            || match.Opponents.Count != 2 || match.Opponents.FirstOrDefault(team => team.Id == command.TeamId) is not { } team)
            return Result.Failure<long>(BetsClosed);
        decimal? pays = BookmakerLines.Find(await LinesAsync(settings, match.Game, cancellationToken), match)?.GetValueOrDefault(team.Id);
        if (pays != command.Pays)
            return Result.Failure<long>(OddsMoved);
        if (pays is not null && (await store.BetsOnAsync(command.GuildId, (int)match.Game, match.Id, cancellationToken))
                .Where(bet => bet.UserId == command.UserId && bet.Pays is not null).Sum(bet => bet.Amount) + command.Amount > settings.MaxBookmakerBet)
            return Result.Failure<long>(TooMuch);
        // Any number of bets on a series, on either team: each one is paid on its own.
        string name = string.Join(" vs ", match.Opponents.Select(item => item.Name));
        if (await store.AddAsync(command.GuildId, command.UserId, -command.Amount, "bet", name, null, clock.UtcNow, false, cancellationToken) is null)
            return Result.Failure<long>(TooPoor);
        return Result.Success(await store.PlaceBetAsync(new CoinBet(0, command.GuildId, command.UserId, (int)match.Game, match.Id, team.Id, team.Name,
            command.Amount, clock.UtcNow, name, begin, Pays: pays), cancellationToken));
    }

    public async Task<Result<IReadOnlyList<CoinBet>>> Handle(PriceBetsCommand command, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var priced = new List<CoinBet>();
        var servers = (await store.ListEnabledAsync(cancellationToken)).Where(server => server.Odds == OddsFrom.Bookmakers).ToDictionary(server => server.GuildId);
        var waiting = new List<IGrouping<(int Game, long MatchId), CoinBet>>();
        foreach (var group in (await store.BetsAsync(null, true, cancellationToken))
                     .Where(bet => bet.Pays is null && bet.BeginAt > now && servers.ContainsKey(bet.GuildId))
                     .GroupBy(bet => (bet.Game, bet.MatchId)).OrderBy(group => group.Key.MatchId))
        {
            // The provider is asked about a series only when the bookmakers have one around that time.
            var lines = await LinesAsync(servers[group.First().GuildId], (Esport)group.Key.Game, cancellationToken);
            if (lines.Any(line => group.Any(bet => (line.Start - bet.BeginAt!.Value).Duration() <= BookmakerLines.Apart)))
                waiting.Add(group);
        }
        foreach (var group in CoinRules.InTurn(waiting, command.MaxSeries, now))
        {
            EsportsMatch? match;
            try
            {
                match = await esports.GetMatchAsync((Esport)group.Key.Game, group.Key.MatchId, cancellationToken);
            }
            catch (Exception error) when (error is HttpRequestException or InvalidOperationException or TaskCanceledException or System.Text.Json.JsonException
                                          && !cancellationToken.IsCancellationRequested)
            {
                continue;
            }
            if (match is not { IsScheduled: true, BeginAt: { } begin } || begin - CoinRules.BetsClose <= clock.UtcNow)
                continue;
            foreach (var pool in group.GroupBy(bet => bet.GuildId))
            {
                var settings = servers[pool.Key];
                if (BookmakerLines.Find(await LinesAsync(settings, match.Game, cancellationToken), match) is not { } pays)
                    continue;
                var staked = (await store.BetsOnAsync(pool.Key, group.Key.Game, group.Key.MatchId, cancellationToken)).Where(bet => bet.Pays is not null)
                    .GroupBy(bet => bet.UserId).ToDictionary(person => person.Key, person => person.Sum(bet => bet.Amount));
                foreach (var bet in pool.OrderBy(bet => bet.At).ThenBy(bet => bet.Id))
                {
                    long total = staked.GetValueOrDefault(bet.UserId) + bet.Amount;
                    if (total > settings.MaxBookmakerBet || !pays.TryGetValue(bet.TeamId, out decimal coefficient)
                        || !await store.SetBetPaysAsync(bet.Id, coefficient, cancellationToken))
                        continue;
                    staked[bet.UserId] = total;
                    priced.Add(bet with { Pays = coefficient });
                }
            }
        }
        return Result.Success<IReadOnlyList<CoinBet>>(priced);
    }

    public async Task<Result<IReadOnlyList<CoinBet>>> Handle(SettleBetsCommand command, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var settled = new List<CoinBet>();
        var due = (await store.BetsAsync(null, true, cancellationToken))
            .Where(bet => bet.BeginAt is not { } begin || begin < now)
            .GroupBy(bet => (bet.Game, bet.MatchId)).OrderBy(group => group.Min(bet => bet.BeginAt ?? DateTimeOffset.MinValue))
            .ThenBy(group => group.Key.MatchId).ToArray();
        var series = CoinRules.InTurn(due, command.MaxSeries, now);
        foreach (var group in series)
        {
            EsportsMatch? match;
            try
            {
                match = await esports.GetMatchAsync((Esport)group.Key.Game, group.Key.MatchId, cancellationToken);
            }
            catch (Exception error) when (error is HttpRequestException or InvalidOperationException or TaskCanceledException or System.Text.Json.JsonException
                                          && !cancellationToken.IsCancellationRequested)
            {
                continue;
            }
            // Put off to a later time: the bets wait for the new start (and show it).
            DateTimeOffset? stored = group.Max(bet => bet.BeginAt);
            if (match is { IsScheduled: true, BeginAt: { } moved } && moved > now && (stored is null || moved > stored))
            {
                await store.SetBetBeginAsync(group.Key.Game, group.Key.MatchId, moved, cancellationToken);
                continue;
            }
            // Canceled (or unknown to the provider) at once; anything else unfinished three days after its latest start too.
            var start = new[] { stored, match?.BeginAt }.OfType<DateTimeOffset>().DefaultIfEmpty(now).Max();
            bool canceled = match is null || match.Status == "canceled" || (!match.IsFinished && now - start > CoinRules.SettleTimeout)
                || (match.IsFinished && match.WinnerId is null);
            if (match is not null && !match.IsFinished && !canceled)
                continue;
            // Every server's bets on the series are separate pools.
            foreach (var pool in group.GroupBy(bet => bet.GuildId))
            {
                var bets = pool.ToArray();
                var payouts = CoinRules.Payouts(bets, canceled ? null : match?.WinnerId);
                foreach (var bet in bets)
                {
                    long payout = payouts[bet.Id];
                    if (payout > 0)
                        await store.AddAsync(bet.GuildId, bet.UserId, payout, canceled || payout == bet.Amount && bet.TeamId != match?.WinnerId ? "bet-refund" : "bet-win",
                            bet.MatchName, null, now, true, cancellationToken);
                    await store.SettleBetAsync(bet.Id, payout, now, cancellationToken);
                    settled.Add(bet with { Payout = payout, Settled = now });
                }
            }
        }
        return Result.Success<IReadOnlyList<CoinBet>>(settled);
    }

    public async Task<Result<IReadOnlyList<BookmakerLine>>> Handle(GetBookmakerLinesQuery query, CancellationToken cancellationToken) =>
        Result.Success(await LinesAsync(await store.GetSettingsAsync(query.GuildId, cancellationToken), query.Game, cancellationToken));

    private async Task<IReadOnlyList<BookmakerLine>> LinesAsync(CoinSettings settings, Esport game, CancellationToken cancellationToken) =>
        settings is { Enabled: true, Odds: OddsFrom.Bookmakers } && bookmakers is not null ? await bookmakers.LinesAsync(game, cancellationToken) : [];

    public async Task<Result<IReadOnlyList<CoinBet>>> Handle(GetBetsQuery query, CancellationToken cancellationToken) =>
        Result.Success(await store.BetsAsync(query.GuildId, false, cancellationToken));
}
