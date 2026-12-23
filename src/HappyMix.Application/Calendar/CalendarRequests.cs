using HappyMix.Application.Abstractions.Calendar;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Calendar;

/// <summary>A celebration on one date.</summary>
/// <param name="Id">A catalog key, or the id of one that a member added.</param>
/// <param name="Own">What the member typed; null for one from the catalog.</param>
/// <param name="Shown">False when the server turned it off.</param>
public sealed record DatedCelebration(string Id, CelebrationKind Kind, DateOnly Date, OwnCelebration? Own, bool Shown);

/// <summary>Celebrations the server shows, from one date to another, in order.</summary>
public sealed record GetCelebrationsQuery(ulong GuildId, DateOnly From, DateOnly To) : IQuery<IReadOnlyList<DatedCelebration>>;

/// <summary>Every celebration, turned off or not, with its next date (the past one when it doesn't come again).</summary>
public sealed record GetAllCelebrationsQuery(ulong GuildId, DateOnly Today) : IQuery<IReadOnlyList<DatedCelebration>>;

/// <param name="Id">The celebration to change; null adds one.</param>
/// <param name="Administrator">May change what others added.</param>
public sealed record SaveCelebrationCommand(ulong GuildId, ulong UserId, bool Administrator, Guid? Id, string? Name, string? About, int Month, int Day, int? Year) : ICommand;

public sealed record RemoveCelebrationCommand(ulong GuildId, ulong UserId, bool Administrator, Guid Id) : ICommand;

/// <summary>Turns a celebration on or off for the whole server.</summary>
public sealed record ShowCelebrationCommand(ulong GuildId, string Id, bool Shown) : ICommand;

public sealed record GetVacationsQuery(ulong GuildId, DateOnly From, DateOnly To) : IQuery<IReadOnlyList<Vacation>>;

/// <summary>Adds one's own vacation or changes it.</summary>
/// <param name="Id">The vacation to change; null adds one.</param>
public sealed record SaveVacationCommand(ulong GuildId, ulong UserId, Guid? Id, DateOnly From, DateOnly To, string? Note, DateOnly Today) : ICommand;

/// <param name="Administrator">May remove other members' vacations.</param>
public sealed record RemoveVacationCommand(ulong GuildId, ulong UserId, bool Administrator, Guid Id) : ICommand;

internal sealed class CalendarHandlers(ICalendarStore store) :
    IQueryHandler<GetCelebrationsQuery, IReadOnlyList<DatedCelebration>>, IQueryHandler<GetAllCelebrationsQuery, IReadOnlyList<DatedCelebration>>,
    ICommandHandler<SaveCelebrationCommand>, ICommandHandler<RemoveCelebrationCommand>, ICommandHandler<ShowCelebrationCommand>,
    IQueryHandler<GetVacationsQuery, IReadOnlyList<Vacation>>, ICommandHandler<SaveVacationCommand>, ICommandHandler<RemoveVacationCommand>
{
    private const int MostCelebrations = 200, MostVacations = 20, LongestVacation = 366;
    private static readonly ErrorDescriptor NoName = new("Calendar.Name", "Calendar_NoName");
    private static readonly ErrorDescriptor BadDate = new("Calendar.Date", "Calendar_BadDate");
    private static readonly ErrorDescriptor BadRange = new("Calendar.Range", "Calendar_BadRange");
    private static readonly ErrorDescriptor TooMany = new("Calendar.TooMany", "Calendar_TooMany");
    private static readonly ErrorDescriptor Gone = new("Calendar.Gone", "Calendar_Gone");
    private static readonly ErrorDescriptor NotYours = new("Calendar.NotYours", "Calendar_NotYours");

    public async Task<Result<IReadOnlyList<DatedCelebration>>> Handle(GetCelebrationsQuery query, CancellationToken cancellationToken)
    {
        var found = new List<DatedCelebration>();
        foreach (var (id, kind, own, on, shown) in await AllAsync(query.GuildId, cancellationToken))
            for (int year = query.From.Year; shown && year <= query.To.Year; year++)
                if (on(year) is { } date && date >= query.From && date <= query.To)
                    found.Add(new DatedCelebration(id, kind, date, own, true));
        return found.OrderBy(item => item.Date).ToArray();
    }

    public async Task<Result<IReadOnlyList<DatedCelebration>>> Handle(GetAllCelebrationsQuery query, CancellationToken cancellationToken) =>
        (await AllAsync(query.GuildId, cancellationToken)).Select(item =>
        {
            int year = query.Today.Year;
            var next = item.On(year) is { } date && date >= query.Today ? date : item.On(year + 1) ?? item.On(item.Own?.Year ?? year)!.Value;
            return new DatedCelebration(item.Id, item.Kind, next, item.Own, item.Shown);
        }).OrderBy(item => item.Date < query.Today).ThenBy(item => item.Date).ToArray();

    public async Task<Result> Handle(SaveCelebrationCommand command, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(command.Name))
            return Result.Failure(NoName);
        // Without a year it comes every year, 29 February included.
        if (command.Year is < 1900 or > 2099 || command.Month is < 1 or > 12 || command.Day < 1 || command.Day > DateTime.DaysInMonth(command.Year ?? 2024, command.Month))
            return Result.Failure(BadDate);
        var all = await store.CelebrationsAsync(command.GuildId, cancellationToken);
        ulong addedBy = command.UserId;
        if (command.Id is { } id)
        {
            if (all.FirstOrDefault(item => item.Id == id) is not { } old)
                return Result.Failure(Gone);
            if (!command.Administrator && old.AddedBy != command.UserId)
                return Result.Failure(NotYours);
            addedBy = old.AddedBy;
        }
        else if (all.Count >= MostCelebrations)
            return Result.Failure(TooMany);
        await store.SaveCelebrationAsync(new OwnCelebration(command.Id ?? Guid.NewGuid(), command.GuildId, addedBy, command.Name.Trim(), Text(command.About),
            command.Month, command.Day, command.Year), cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(RemoveCelebrationCommand command, CancellationToken cancellationToken)
    {
        if ((await store.CelebrationsAsync(command.GuildId, cancellationToken)).FirstOrDefault(item => item.Id == command.Id) is not { } old)
            return Result.Failure(Gone);
        if (!command.Administrator && old.AddedBy != command.UserId)
            return Result.Failure(NotYours);
        await store.RemoveCelebrationAsync(command.GuildId, command.Id, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(ShowCelebrationCommand command, CancellationToken cancellationToken)
    {
        if (!(await AllAsync(command.GuildId, cancellationToken)).Any(item => item.Id == command.Id))
            return Result.Failure(Gone);
        await store.SetHiddenAsync(command.GuildId, command.Id, !command.Shown, cancellationToken);
        return Result.Success();
    }

    public async Task<Result<IReadOnlyList<Vacation>>> Handle(GetVacationsQuery query, CancellationToken cancellationToken) =>
        Result.Success(await store.VacationsAsync(query.GuildId, query.From, query.To, cancellationToken));

    public async Task<Result> Handle(SaveVacationCommand command, CancellationToken cancellationToken)
    {
        var (from, to, today) = (command.From, command.To, command.Today);
        if (to < from || to.DayNumber - from.DayNumber >= LongestVacation || from < today.AddYears(-1) || from > today.AddYears(2))
            return Result.Failure(BadRange);
        if (command.Id is { } id)
        {
            if (await store.FindVacationAsync(command.GuildId, id, cancellationToken) is not { } old)
                return Result.Failure(Gone);
            if (old.UserId != command.UserId)
                return Result.Failure(NotYours);
        }
        else if ((await store.VacationsAsync(command.GuildId, today, DateOnly.MaxValue, cancellationToken)).Count(item => item.UserId == command.UserId) >= MostVacations)
            return Result.Failure(TooMany);
        await store.SaveVacationAsync(new Vacation(command.Id ?? Guid.NewGuid(), command.GuildId, command.UserId, from, to, Text(command.Note)), cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(RemoveVacationCommand command, CancellationToken cancellationToken)
    {
        if (await store.FindVacationAsync(command.GuildId, command.Id, cancellationToken) is not { } old)
            return Result.Failure(Gone);
        if (!command.Administrator && old.UserId != command.UserId)
            return Result.Failure(NotYours);
        await store.RemoveVacationAsync(command.GuildId, command.Id, cancellationToken);
        return Result.Success();
    }

    private sealed record Item(string Id, CelebrationKind Kind, OwnCelebration? Own, Func<int, DateOnly?> On, bool Shown);

    private async Task<IReadOnlyList<Item>> AllAsync(ulong guildId, CancellationToken cancellationToken)
    {
        var hidden = await store.HiddenAsync(guildId, cancellationToken);
        var own = await store.CelebrationsAsync(guildId, cancellationToken);
        return CelebrationCatalog.All.Select(item => new Item(item.Key, item.Kind, null, year => item.On(year), !hidden.Contains(item.Key)))
            .Concat(own.Select(item => new Item(item.Id.ToString(), CelebrationKind.Own, item, item.On, !hidden.Contains(item.Id.ToString())))).ToArray();
    }

    private static string? Text(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
