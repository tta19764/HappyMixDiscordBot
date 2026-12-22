using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Quiet;
using HappyMix.Application.Events;
using HappyMix.Application.Guilds;
using HappyMix.Application.Quiet;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Plan;

public sealed record WeekdayHours(DayOfWeek Day, IReadOnlyList<HourSpan> Spans);

/// <summary>The member's usual week in the server's time zone, Monday first.</summary>
/// <param name="QuietUntil">When the do-not-disturb that is on now ends.</param>
/// <param name="Held">Messages waiting for it to end.</param>
public sealed record MyWeek(string TimeZone, IReadOnlyList<WeekdayHours> Days, DateTimeOffset? QuietUntil, int Held);

/// <summary>An event on a day, in minutes of it. Without a title it is someone's event the viewer isn't part of.</summary>
public sealed record BusySpan(int From, int To, Guid? EventId, DateOnly? Date, string? Title);

/// <param name="Changed">The date has hours of its own instead of the usual ones.</param>
public sealed record DayHours(DateOnly Date, bool Changed, IReadOnlyList<HourSpan> Spans, IReadOnlyList<BusySpan> Events);

public sealed record QuietPeriod(Guid Id, DateTimeOffset Start, DateTimeOffset End);

/// <summary>Seven dates of the member, and their do-not-disturb on dates from now on.</summary>
public sealed record MyDays(string TimeZone, DateOnly Today, IReadOnlyList<DayHours> Days, IReadOnlyList<QuietPeriod> Quiet);

public sealed record PlanBoardRow(ulong UserId, IReadOnlyList<HourSpan> Spans, IReadOnlyList<BusySpan> Events);

/// <summary>When people are free on one date.</summary>
public sealed record PlanBoard(string TimeZone, DateOnly Today, DateOnly Date, IReadOnlyList<PlanBoardRow> Rows);

public sealed record GetMyWeekQuery(ulong GuildId, ulong UserId, string DefaultTimeZone) : IQuery<MyWeek>;

/// <summary>Replaces the usual week. Do-not-disturb hours go to the person's account (every server), the others to this server.</summary>
public sealed record SaveMyWeekCommand(ulong GuildId, ulong UserId, IReadOnlyList<WeekdayHours> Days, string DefaultTimeZone) : ICommand<MyWeek>;

/// <param name="From">The first of seven dates; today when missing or earlier.</param>
public sealed record GetMyDaysQuery(ulong GuildId, ulong UserId, DateOnly? From, string DefaultTimeZone) : IQuery<MyDays>;

/// <summary>Gives one date its own hours instead of the usual ones; null <paramref name="Spans"/> goes back to the usual day.</summary>
public sealed record SaveMyDayCommand(ulong GuildId, ulong UserId, DateOnly Date, IReadOnlyList<HourSpan>? Spans, string DefaultTimeZone) : ICommand<DayHours>;

/// <param name="GroupId">Only a group the viewer belongs to.</param>
/// <param name="People">Everyone in the server when both are missing. The viewer is always included.</param>
public sealed record GetPlanBoardQuery(ulong GuildId, ulong ViewerId, Guid? GroupId, IReadOnlyList<ulong>? People, DateOnly? Date, string DefaultTimeZone)
    : IQuery<PlanBoard>;

internal sealed class PlanHoursHandlers(IAvailabilityStore availability, IQuietStore quiet, IEventStore events, IAccountLinkStore accountLinks,
    IGuildSettingsStore settings, IDashboardDiscord discord, IClock clock, ISender sender) :
    IQueryHandler<GetMyWeekQuery, MyWeek>, ICommandHandler<SaveMyWeekCommand, MyWeek>, IQueryHandler<GetMyDaysQuery, MyDays>,
    ICommandHandler<SaveMyDayCommand, DayHours>, IQueryHandler<GetPlanBoardQuery, PlanBoard>
{
    private const int MaxSpans = 12, MaxDaysAhead = 180;
    private static readonly DayOfWeek[] Week = [DayOfWeek.Monday, DayOfWeek.Tuesday, DayOfWeek.Wednesday, DayOfWeek.Thursday, DayOfWeek.Friday, DayOfWeek.Saturday, DayOfWeek.Sunday];
    private static readonly ErrorDescriptor Invalid = new("Availability.Invalid", "Plan_HoursInvalid");
    private static readonly ErrorDescriptor TooFar = new("Availability.Date", "Plan_DateInvalid");
    private static readonly ErrorDescriptor TooManyQuiet = new("Quiet.TooMany", "You already have the most do-not-disturb times allowed. Remove one first.");

    public async Task<Result<MyWeek>> Handle(GetMyWeekQuery query, CancellationToken cancellationToken)
    {
        var zone = await ZoneAsync(query.GuildId, query.DefaultTimeZone, cancellationToken);
        ulong member = (await accountLinks.LoadAsync(query.GuildId)).Member(query.UserId);
        return await WeekAsync(query.GuildId, query.UserId, member, zone);
    }

    public async Task<Result<MyWeek>> Handle(SaveMyWeekCommand command, CancellationToken cancellationToken)
    {
        if (command.Days.Count != 7 || command.Days.Select(day => day.Day).Distinct().Count() != 7 || !command.Days.All(day => Valid(day.Spans)))
            return Result.Failure<MyWeek>(Invalid);
        var zone = await ZoneAsync(command.GuildId, command.DefaultTimeZone, cancellationToken);
        ulong member = (await accountLinks.LoadAsync(command.GuildId)).Member(command.UserId);
        var before = await WeekAsync(command.GuildId, command.UserId, member, zone);
        var week = command.Days.ToDictionary(day => day.Day, day => HourSpans.Flatten(day.Spans));
        static bool IsQuiet(HourSpan span) => span.Kind == HourKind.DoNotDisturb;
        IReadOnlyDictionary<DayOfWeek, IReadOnlyList<HourSpan>> Part(bool quietHours) =>
            week.ToDictionary(day => day.Key, day => (IReadOnlyList<HourSpan>)day.Value.Where(span => IsQuiet(span) == quietHours).ToArray());

        // Do-not-disturb is left as it was typed unless it changed: it belongs to the account, not to this server.
        if (before.Days.Any(day => !day.Spans.Where(IsQuiet).SequenceEqual(week[day.Day].Where(IsQuiet))))
        {
            var ranges = HourSpans.Join(Part(true)).Select(range => new QuietWeekly(Guid.NewGuid(), range.Day, range.Start, range.End, zone.Id)).ToArray();
            if (ranges.Length + (await quiet.GetAsync(command.UserId)).Dates.Count > QuietRules.MaxRanges)
                return Result.Failure<MyWeek>(TooManyQuiet);
            foreach (var day in Week)
                await quiet.ReplaceWeeklyDayAsync(command.UserId, day, ranges.Where(range => range.Day == day).ToArray());
        }
        await availability.ReplaceWeekAsync(command.GuildId, member, HourSpans.Join(Part(false))
            .Select(range => new WeeklyAvailability(range.Day, range.Start, range.End, zone.Id, range.Kind == HourKind.Maybe)).ToArray());
        return await WeekAsync(command.GuildId, command.UserId, member, zone);
    }

    public async Task<Result<MyDays>> Handle(GetMyDaysQuery query, CancellationToken cancellationToken)
    {
        var zone = await ZoneAsync(query.GuildId, query.DefaultTimeZone, cancellationToken);
        var today = Today(zone);
        var from = query.From is { } asked && asked > today && asked <= today.AddDays(MaxDaysAhead) ? asked : today;
        ulong member = (await accountLinks.LoadAsync(query.GuildId)).Member(query.UserId);
        var now = clock.UtcNow;
        return new MyDays(zone.Id, today, await DaysAsync(query.GuildId, query.UserId, member, from, 7, zone),
            (await quiet.GetAsync(query.UserId)).Dates.Where(range => range.End > now).OrderBy(range => range.Start)
                .Select(range => new QuietPeriod(range.Id, range.Start, range.End)).ToArray());
    }

    public async Task<Result<DayHours>> Handle(SaveMyDayCommand command, CancellationToken cancellationToken)
    {
        var zone = await ZoneAsync(command.GuildId, command.DefaultTimeZone, cancellationToken);
        var today = Today(zone);
        if (command.Date < today || command.Date > today.AddDays(MaxDaysAhead))
            return Result.Failure<DayHours>(TooFar);
        if (command.Spans is not null && !Valid(command.Spans))
            return Result.Failure<DayHours>(Invalid);
        ulong member = (await accountLinks.LoadAsync(command.GuildId)).Member(command.UserId);
        DateTimeOffset start = LocalTimes.StartOfDay(command.Date, zone), end = LocalTimes.StartOfDay(command.Date.AddDays(1), zone);
        DateTimeOffset At(int minute) => HourSpans.Instant(command.Date, minute, zone);
        var spans = HourSpans.Flatten(command.Spans ?? []);

        // The usual week's do-not-disturb stays on; only what is added to it is saved for the date.
        var schedule = await quiet.GetAsync(command.UserId);
        IReadOnlyList<HourSpan> Quiet(QuietSchedule from) => QuietHours.Intervals(from, start, end)
            .Select(item => HourSpans.On(command.Date, item.Start, item.End, HourKind.DoNotDisturb, zone)).OfType<HourSpan>().ToArray();
        var usual = Quiet(schedule with { Dates = [] });
        var added = HourSpans.Without(spans.Where(span => span.Kind == HourKind.DoNotDisturb), usual).ToArray();
        if (!added.SequenceEqual(HourSpans.Without(Quiet(schedule with { Weekly = [] }), usual)))
        {
            var old = schedule.Dates.Where(range => range.Start < end && start < range.End).ToArray();
            var ranges = added.Select(span => new QuietDates(Guid.NewGuid(), At(span.From), At(span.To)))
                .Concat(old.Where(range => range.Start < start).Select(range => new QuietDates(Guid.NewGuid(), range.Start, start)))
                .Concat(old.Where(range => range.End > end).Select(range => new QuietDates(Guid.NewGuid(), end, range.End))).ToArray();
            if (schedule.Weekly.Count + schedule.Dates.Count - old.Length + ranges.Length > QuietRules.MaxRanges)
                return Result.Failure<DayHours>(TooManyQuiet);
            foreach (var range in old)
                await quiet.RemoveAsync(command.UserId, range.Id);
            if (ranges.Length > 0)
                await quiet.AddDatesAsync(command.UserId, ranges);
        }
        await availability.ReplaceDateAsync(command.GuildId, member, command.Date, start, end, spans.Where(span => span.Kind is HourKind.Free or HourKind.Maybe)
            .Select(span => new AvailabilityWindow(Guid.NewGuid(), At(span.From), At(span.To), span.Kind == HourKind.Maybe))
            .Where(window => window.End > window.Start).ToArray(), own: command.Spans is not null);
        return (await DaysAsync(command.GuildId, command.UserId, member, command.Date, 1, zone))[0];
    }

    public async Task<Result<PlanBoard>> Handle(GetPlanBoardQuery query, CancellationToken cancellationToken)
    {
        IEnumerable<ulong> people;
        if (query.GroupId is { } groupId)
        {
            var groups = (await sender.Send(new GetEventGroupsQuery(query.GuildId, query.ViewerId), cancellationToken)).Value;
            if (groups.FirstOrDefault(group => group.Id == groupId) is not { } group)
                return Result.Failure<PlanBoard>(new("Group.NotFound", GroupWorkspaceQueries.NotFound));
            people = group.MemberIds;
        }
        else
        {
            var humans = (await discord.PeopleAsync(query.GuildId, cancellationToken)).Values.Where(person => person is { InServer: true, IsBot: false }).Select(person => person.Id);
            people = query.People is { } chosen ? humans.Intersect(chosen) : humans;
        }
        var board = (await sender.Send(new GetMembersAvailabilityQuery(query.GuildId, people.Prepend(query.ViewerId).Distinct().ToArray(), query.Date,
            query.DefaultTimeZone), cancellationToken)).Value;
        var zone = LocalTimes.FindZone(board.TimeZone) ?? TimeZoneInfo.Utc;
        var busy = (await sender.Send(new GetMembersEventsQuery(query.GuildId, query.ViewerId, board.Rows.Select(row => row.UserId).ToArray(),
            LocalTimes.StartOfDay(board.Date, zone), LocalTimes.StartOfDay(board.Date.AddDays(1), zone)), cancellationToken)).Value.ToLookup(item => item.UserId);
        static int Minutes(double hours) => (int)Math.Round(hours * 60);
        return new PlanBoard(board.TimeZone, board.Today, board.Date, board.Rows.Select(row => new PlanBoardRow(row.UserId,
            HourSpans.Flatten(row.Ranges.Select(range => (range, Kind: range.Source == AvailabilitySource.Voice ? HourKind.Voice
                    : range.Tentative ? HourKind.Maybe : HourKind.Free))
                .Concat(row.QuietRanges.Select(range => (range, Kind: HourKind.DoNotDisturb)))
                .Select(item => new HourSpan(Minutes(GroupAvailabilityBoard.StartHours(item.range)), Minutes(GroupAvailabilityBoard.EndHours(item.range)), item.Kind))),
            busy[row.UserId].Select(item => Busy(board.Date, item.Start, item.End, item.Visible ? item.EventId : null, item.Date, item.Title, zone))
                .OfType<BusySpan>().ToArray())).ToArray());
    }

    private static BusySpan? Busy(DateOnly date, DateTimeOffset start, DateTimeOffset end, Guid? id, DateOnly eventDate, string title, TimeZoneInfo zone) =>
        HourSpans.On(date, start, end, HourKind.Free, zone) is { } span ? new BusySpan(span.From, span.To, id, id is null ? null : eventDate, id is null ? null : title) : null;

    private static bool Valid(IReadOnlyList<HourSpan> spans) => spans.Count <= MaxSpans
        && spans.All(span => span.From >= 0 && span.To <= HourSpans.Day && span.From < span.To && span.Kind != HourKind.Voice && Enum.IsDefined(span.Kind));

    private DateOnly Today(TimeZoneInfo zone) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.UtcNow, zone).DateTime);

    private async Task<TimeZoneInfo> ZoneAsync(ulong guildId, string defaultZone, CancellationToken cancellationToken) =>
        LocalTimes.FindZone((await settings.GetAsync(guildId, cancellationToken))?.TimeZoneId ?? defaultZone) ?? LocalTimes.FindZone(defaultZone) ?? TimeZoneInfo.Utc;

    private async Task<MyWeek> WeekAsync(ulong guildId, ulong user, ulong member, TimeZoneInfo zone)
    {
        var weekly = await availability.ListWeeklyAsync(guildId, member);
        var schedule = await quiet.GetAsync(user);
        // A week without a clock change shows ranges at their usual times.
        var first = Today(zone);
        if (zone.GetUtcOffset(first.AddDays(-2).ToDateTime(TimeOnly.MinValue)) != zone.GetUtcOffset(first.AddDays(9).ToDateTime(TimeOnly.MinValue)))
            first = first.AddDays(21);
        var days = Enumerable.Range(0, 7).Select(first.AddDays).ToDictionary(date => date.DayOfWeek, date => Spans(date, weekly, schedule with { Dates = [] }, [], zone));
        return new MyWeek(zone.Id, Week.Select(day => new WeekdayHours(day, days[day])).ToArray(), QuietHours.Until(schedule, clock.UtcNow), await quiet.CountHeldAsync(user));
    }

    private async Task<DayHours[]> DaysAsync(ulong guildId, ulong user, ulong member, DateOnly from, int count, TimeZoneInfo zone)
    {
        DateTimeOffset start = LocalTimes.StartOfDay(from, zone), end = LocalTimes.StartOfDay(from.AddDays(count), zone);
        var snapshot = await availability.ListForMembersAsync(guildId, [member], start, end);
        var weekly = snapshot.Weekly.Select(item => item.Weekly).ToArray();
        var windows = snapshot.Windows.Select(item => item.Window).ToArray();
        var schedule = await quiet.GetAsync(user);
        var going = (await events.ListForUserAsync(guildId, member, start)).SelectMany(details => details.Occurrences.Where(date => date.Status != OccurrenceStatus.Canceled
            && date.Start < end && (details.Event.OrganizerId == member || details.Responses.Any(answer => answer.UserId == member && answer.Date == date.Date && answer.Accepted)))
            .Select(date => (details.Event, Date: date))).ToArray();
        return Enumerable.Range(0, count).Select(from.AddDays).Select(date =>
        {
            DateTimeOffset dayStart = LocalTimes.StartOfDay(date, zone), dayEnd = LocalTimes.StartOfDay(date.AddDays(1), zone);
            bool own = snapshot.HasOwnHours(member, date);
            return new DayHours(date, own || windows.Any(window => window.Start < dayEnd && dayStart < window.End)
                    || schedule.Dates.Any(range => range.Start < dayEnd && dayStart < range.End),
                Spans(date, own ? [] : weekly, schedule, windows, zone),
                going.Select(item => Busy(date, item.Date.Start, item.Date.End, item.Event.Id, item.Date.Date, item.Event.Title, zone)).OfType<BusySpan>().ToArray());
        }).ToArray();
    }

    private static IReadOnlyList<HourSpan> Spans(DateOnly date, IEnumerable<WeeklyAvailability> weekly, QuietSchedule schedule,
        IEnumerable<AvailabilityWindow> windows, TimeZoneInfo zone)
    {
        static HourKind Kind(bool tentative) => tentative ? HourKind.Maybe : HourKind.Free;
        DateTimeOffset start = LocalTimes.StartOfDay(date, zone), end = LocalTimes.StartOfDay(date.AddDays(1), zone);
        return HourSpans.Flatten(windows.Select(window => HourSpans.On(date, window.Start, window.End, Kind(window.Tentative), zone))
            .Concat(weekly.SelectMany(range => WeeklyOccurrences.ForDate(range, date).Select(item => HourSpans.On(date, item.Start, item.End, Kind(range.Tentative), zone))))
            .Concat(QuietHours.Intervals(schedule, start, end).Select(item => HourSpans.On(date, item.Start, item.End, HourKind.DoNotDisturb, zone)))
            .OfType<HourSpan>());
    }
}
