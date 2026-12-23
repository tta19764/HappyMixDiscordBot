namespace HappyMix.Application.Abstractions.Activity;

/// <summary>Time a member spent in games from <c>from</c> on, and the game they played most in that time.</summary>
public sealed record GameTime(ulong UserId, long Seconds, string? TopGame, long TopSeconds = 0);

/// <summary>A game played on the server from a day on: total time and how many members played it.</summary>
public sealed record ServerGame(string Game, long Seconds, IReadOnlyList<ulong> PlayerIds)
{
    public int Players => PlayerIds.Count;
}

/// <summary>One game a member played from a day on: time, which sources saw it (1 Steam, 2 Discord) and the last day.</summary>
public sealed record GamePlayed(string Game, long Seconds, int Sources, DateOnly LastDay);

/// <summary>A weekly title: the week's leader in one leaderboard category (<see cref="Kind"/>), with the winning value as text.</summary>
/// <param name="Coins">What it pays when it is given; not filled in for titles read later.</param>
public sealed record MemberTitle(ulong GuildId, ulong UserId, string Kind, DateOnly WeekStart, string Value, DateTimeOffset At, long Coins = 0);

/// <summary>Game time per member and day (kept for good, unlike play sessions) and the weekly titles each server awarded.</summary>
public interface ILeaderboardStore
{
    /// <summary>Adds a finished play session, split over the UTC days it covered.</summary>
    Task AddGameTimeAsync(ulong userId, string game, DateTimeOffset started, DateTimeOffset ended, int sources = 0, CancellationToken cancellationToken = default);

    /// <summary>Games these members played from the UTC day <paramref name="from"/> on (all when null), most played first.</summary>
    Task<IReadOnlyList<ServerGame>> ServerGamesAsync(IReadOnlyCollection<ulong> userIds, DateOnly? from, int take, CancellationToken cancellationToken = default);

    /// <summary>A member's games from the UTC day <paramref name="from"/> on (all when null), most played first.</summary>
    Task<IReadOnlyList<GamePlayed>> PlayedAsync(ulong userId, DateOnly? from, CancellationToken cancellationToken = default);

    /// <summary>Deletes a member's time in one game (compared by normalized name).</summary>
    Task ForgetGameAsync(ulong userId, string game, CancellationToken cancellationToken = default);

    /// <summary>Total game time of these members from the UTC day <paramref name="from"/> on (all of it when null).</summary>
    Task<IReadOnlyList<GameTime>> GameTimeAsync(IReadOnlyCollection<ulong> userIds, DateOnly? from, CancellationToken cancellationToken = default);

    /// <summary>Saves a title and pays its coins, both or neither; false when the server already gave this kind of title for that week.</summary>
    Task<bool> AwardAsync(MemberTitle title, CancellationToken cancellationToken = default);

    /// <summary>A server's titles, newest first; only one member's when <paramref name="userId"/> is set.</summary>
    Task<IReadOnlyList<MemberTitle>> TitlesAsync(ulong guildId, ulong? userId = null, CancellationToken cancellationToken = default);
}
