namespace HappyMix.Application.Abstractions.Calendar;

/// <summary>A celebration that someone added to a server's calendar.</summary>
/// <param name="Year">The only year it is in; null for every year.</param>
public sealed record OwnCelebration(Guid Id, ulong GuildId, ulong AddedBy, string Name, string? About, int Month, int Day, int? Year)
{
    /// <summary>Its date in a year; 29 February falls on 28 February in other years. Null in years it isn't in.</summary>
    public DateOnly? On(int year) => Year is { } only && only != year ? null : new DateOnly(year, Month, Math.Min(Day, DateTime.DaysInMonth(year, Month)));
}

/// <summary>Days a member has off, the first and the last one included. It says nothing about whether they are on the server then.</summary>
/// <param name="Note">Anything worth knowing; everyone on the server sees it.</param>
public sealed record Vacation(Guid Id, ulong GuildId, ulong UserId, DateOnly From, DateOnly To, string? Note);

public interface ICalendarStore
{
    Task<IReadOnlyList<OwnCelebration>> CelebrationsAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Adds a celebration, or changes the one with the same id.</summary>
    Task SaveCelebrationAsync(OwnCelebration celebration, CancellationToken cancellationToken = default);
    Task RemoveCelebrationAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default);

    /// <summary>Ids of the celebrations the server turned off: catalog keys and own ones.</summary>
    Task<IReadOnlySet<string>> HiddenAsync(ulong guildId, CancellationToken cancellationToken = default);
    Task SetHiddenAsync(ulong guildId, string id, bool hidden, CancellationToken cancellationToken = default);

    /// <summary>Vacations with at least one day from <paramref name="from"/> to <paramref name="until"/>, the earliest first.</summary>
    Task<IReadOnlyList<Vacation>> VacationsAsync(ulong guildId, DateOnly from, DateOnly until, CancellationToken cancellationToken = default);
    Task<Vacation?> FindVacationAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default);

    /// <summary>Adds a vacation, or changes the one with the same id.</summary>
    Task SaveVacationAsync(Vacation vacation, CancellationToken cancellationToken = default);
    Task RemoveVacationAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default);
}
