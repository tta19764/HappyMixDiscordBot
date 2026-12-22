namespace HappyMix.Application.Abstractions.Guilds;

/// <summary>Numbers a server can choose for itself. The defaults are what every server had before they could be changed.</summary>
/// <param name="WeekMatches">Fewest Dota 2 matches that put a member on the weekly winrate list; <paramref name="AllTimeMatches"/>: on the all-time one.</param>
/// <param name="TopGames">How many of the server's games the leaderboard lists.</param>
/// <param name="TitleHour">The hour on Sunday, in the server's zone, from which the week's titles are given.</param>
/// <param name="BirthdayHour">The hour from which birthday messages go out.</param>
/// <param name="InviteDays">Invitations go out this many days before each date, so a long series doesn't send everything at once.</param>
/// <param name="MaxInvitees">Most people one event can invite.</param>
/// <param name="LinkedAccounts">Most other Discord accounts a member can link.</param>
/// <param name="ClipRepostMinutes">The same clip goes to the same channel at most once in this time.</param>
/// <param name="ClipMisses">Checks in a row a clip must be missing before it is hidden.</param>
public sealed record ServerRules(ulong GuildId, int WeekMatches = 5, int AllTimeMatches = 10, int TopGames = 10, int TitleHour = 23, int BirthdayHour = 9,
    int InviteDays = 3, int MaxInvitees = 50, int LinkedAccounts = 5, int ClipRepostMinutes = 10, int ClipMisses = 2)
{
    /// <summary>The highest number a server can allow for one event.</summary>
    public const int MostInvitees = 100;
}

public interface IServerRulesStore
{
    /// <summary>The server's rules; the defaults when it never changed them.</summary>
    Task<ServerRules> GetAsync(ulong guildId, CancellationToken cancellationToken = default);

    Task SaveAsync(ServerRules rules, CancellationToken cancellationToken = default);
}

/// <summary>Used when no database is registered: every server has the defaults and can't change them.</summary>
internal sealed class DefaultServerRules : IServerRulesStore
{
    public Task<ServerRules> GetAsync(ulong guildId, CancellationToken cancellationToken = default) => Task.FromResult(new ServerRules(guildId));

    public Task SaveAsync(ServerRules rules, CancellationToken cancellationToken = default) => throw new NotSupportedException("No store for server rules is registered.");
}
