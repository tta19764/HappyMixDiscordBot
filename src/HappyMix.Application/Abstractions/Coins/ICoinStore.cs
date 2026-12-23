namespace HappyMix.Application.Abstractions.Coins;

/// <summary>
/// A server's coins: off until an administrator turns them on. Members earn them for time in voice with the mic on and
/// for messages (up to a daily number), per the server's rates. <see cref="PenaltyChannelId"/> is where penalties are posted (0: nowhere). A penalty may be appealed for
/// <see cref="AppealDays"/> days, and administrators vote on an appeal for up to <see cref="AppealVoteHours"/> hours.
/// <see cref="Odds"/> is where coefficients come from (<see cref="OddsFrom"/>). At bookmakers' ones the server pays the winnings, so a member may stake
/// only <see cref="MaxBookmakerBet"/> coins on a series. Each weekly title pays <see cref="WeeklyTitle"/> coins (0: nothing).
/// </summary>
public sealed record CoinSettings(ulong GuildId, bool Enabled = false, int VoicePerHour = 10, int PerMessage = 1, int MessagesPerDay = 30,
    ulong PenaltyChannelId = 0, int AppealDays = 7, int AppealVoteHours = 24, string Odds = OddsFrom.Players, int MaxBookmakerBet = 500,
    int WeeklyTitle = 100);

/// <summary>Coefficients: the winners share what the losers staked, or what bookmakers pay (the first where they don't have a series).</summary>
public static class OddsFrom
{
    public const string Players = "players", Bookmakers = "bookmakers";
}

/// <summary>One change to a member's coins. Kinds: activity, title (the note is its category), rent, penalty, bet, bet-win, bet-refund.</summary>
public sealed record CoinEntry(long Id, ulong UserId, long Amount, string Kind, string? Note, ulong? By, DateTimeOffset At);

/// <summary>How an appeal ended: the penalty was wrong (overturned), fair (upheld), or the administrators were split.</summary>
public enum AppealOutcome { Overturned, Upheld, Split }

/// <summary>
/// A member's appeal against a penalty (<see cref="EntryId"/>, which took <see cref="Amount"/> coins), decided by the
/// administrators' vote <see cref="PollId"/>: "fair" is answer 0, "wrong" answer 1.
/// </summary>
public sealed record CoinAppeal(long Id, ulong GuildId, long EntryId, ulong UserId, ulong By, long Amount, string Reason, Guid PollId,
    DateTimeOffset At, DateTimeOffset? ResolvedAt = null, AppealOutcome? Outcome = null);

/// <summary>A member's balance, and what they earned since a moment (activity, weekly titles and won bets).</summary>
public sealed record CoinTotal(ulong UserId, long Balance, long Earned);

/// <summary>A role members can rent in the shop, for <see cref="PricePerHour"/> coins an hour.</summary>
public sealed record ShopRole(ulong RoleId, int PricePerHour);

/// <summary>A rented role: paid hour by hour until <see cref="PaidUntil"/>; ended when stopped or when the coins ran out.</summary>
public sealed record RoleRental(long Id, ulong GuildId, ulong UserId, ulong RoleId, int PricePerHour, DateTimeOffset Started, DateTimeOffset PaidUntil,
    DateTimeOffset? Ended = null);

/// <summary>
/// A bet on an esports series: <see cref="Amount"/> coins on <see cref="TeamId"/>. Settled with <see cref="Payout"/>
/// (0 when lost, the stake back when refunded).
/// </summary>
/// <param name="Pays">The bookmakers' coefficient it was placed at, which stays; null when the winners share what was staked.</param>
public sealed record CoinBet(long Id, ulong GuildId, ulong UserId, int Game, long MatchId, long TeamId, string TeamName, long Amount, DateTimeOffset At,
    string MatchName, DateTimeOffset? BeginAt, long? Payout = null, DateTimeOffset? Settled = null, decimal? Pays = null);

/// <summary>Time in voice with the mic on and messages of one member on one day.</summary>
public sealed record CoinActivity(ulong UserId, long VoiceSeconds, int Messages);

public interface ICoinStore
{
    Task<CoinSettings> GetSettingsAsync(ulong guildId, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<CoinSettings>> ListEnabledAsync(CancellationToken cancellationToken = default);

    Task SaveSettingsAsync(CoinSettings settings, CancellationToken cancellationToken = default);

    Task<long> BalanceAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Adds <paramref name="amount"/> (negative to take). Without <paramref name="allowNegative"/> nothing changes and null
    /// comes back when the balance would drop below zero. Returns the new balance.
    /// </summary>
    Task<long?> AddAsync(ulong guildId, ulong userId, long amount, string kind, string? note, ulong? by, DateTimeOffset at, bool allowNegative,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Takes up to <paramref name="amount"/>, never more than the member has, so the balance stops at 0; the entry is
    /// written even when nothing could be taken. Returns what was taken and the new balance.
    /// </summary>
    Task<(long Taken, long Balance)> TakeUpToAsync(ulong guildId, ulong userId, long amount, string kind, string? note, ulong? by, DateTimeOffset at,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<CoinTotal>> TotalsAsync(ulong guildId, DateTimeOffset since, CancellationToken cancellationToken = default);

    /// <summary>The newest entries first: one member's, or everyone's; only one kind when <paramref name="kind"/> is given.</summary>
    Task<IReadOnlyList<CoinEntry>> HistoryAsync(ulong guildId, ulong? userId, string? kind, int limit, CancellationToken cancellationToken = default);

    /// <summary>Each member's voice time with the mic on and messages on <paramref name="day"/> (UTC), from the activity counts.</summary>
    Task<IReadOnlyList<CoinActivity>> ActivityAsync(ulong guildId, DateOnly day, CancellationToken cancellationToken = default);

    /// <summary>What was already paid for on <paramref name="day"/>.</summary>
    Task<IReadOnlyDictionary<ulong, CoinActivity>> PaidAsync(ulong guildId, DateOnly day, CancellationToken cancellationToken = default);

    /// <summary>Records <paramref name="paid"/> as paid for and adds <paramref name="coins"/> to the day's single "activity" entry.</summary>
    Task PayActivityAsync(ulong guildId, DateOnly day, CoinActivity paid, long coins, DateTimeOffset at, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ShopRole>> ShopAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Puts a role in the shop at a price, or takes it out with a price of 0.</summary>
    Task SetShopRoleAsync(ulong guildId, ulong roleId, int pricePerHour, CancellationToken cancellationToken = default);

    /// <summary>Rentals of one server, or of all when <paramref name="guildId"/> is null; only running ones with <paramref name="activeOnly"/>.</summary>
    Task<IReadOnlyList<RoleRental>> RentalsAsync(ulong? guildId, bool activeOnly, CancellationToken cancellationToken = default);

    Task<long> StartRentalAsync(RoleRental rental, CancellationToken cancellationToken = default);

    Task SetPaidUntilAsync(long rentalId, DateTimeOffset paidUntil, CancellationToken cancellationToken = default);

    Task EndRentalAsync(long rentalId, DateTimeOffset at, CancellationToken cancellationToken = default);

    Task<long> PlaceBetAsync(CoinBet bet, CancellationToken cancellationToken = default);

    /// <summary>Bets of one server, or of all; only unsettled ones with <paramref name="openOnly"/>.</summary>
    Task<IReadOnlyList<CoinBet>> BetsAsync(ulong? guildId, bool openOnly, CancellationToken cancellationToken = default);

    /// <summary>How many bets each member won, counting only those that brought more than the stake.</summary>
    Task<IReadOnlyDictionary<ulong, int>> BetsWonAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>One entry of a server's history.</summary>
    Task<CoinEntry?> EntryAsync(ulong guildId, long entryId, CancellationToken cancellationToken = default);

    /// <summary>Saves a new appeal; null when the penalty was already appealed.</summary>
    Task<long?> AddAppealAsync(CoinAppeal appeal, CancellationToken cancellationToken = default);

    /// <summary>A server's appeals, newest first, or the open ones of every server when <paramref name="guildId"/> is null.</summary>
    Task<IReadOnlyList<CoinAppeal>> AppealsAsync(ulong? guildId, CancellationToken cancellationToken = default);

    Task ResolveAppealAsync(long appealId, AppealOutcome outcome, DateTimeOffset at, CancellationToken cancellationToken = default);

    /// <summary>Every bet a server's members placed on one series, settled or not.</summary>
    Task<IReadOnlyList<CoinBet>> BetsOnAsync(ulong guildId, int game, long matchId, CancellationToken cancellationToken = default);

    Task SettleBetAsync(long betId, long payout, DateTimeOffset at, CancellationToken cancellationToken = default);

    /// <summary>Moves the start of a series' open bets, when the series was put off to a later time.</summary>
    Task SetBetBeginAsync(int game, long matchId, DateTimeOffset begin, CancellationToken cancellationToken = default);

    /// <summary>Gives an open bet without a coefficient the bookmakers' one. False when it has one already or is settled.</summary>
    Task<bool> SetBetPaysAsync(long betId, decimal pays, CancellationToken cancellationToken = default);
}
