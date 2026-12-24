using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Streaks;
using HappyMix.Application.Guilds;
using HappyMix.Application.Quiet;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Streaks;

/// <param name="Days">How many days in a row it goes on; today counts once it is done.</param>
/// <param name="Done">The days that were done.</param>
public sealed record StreakState(Streak Streak, int Days, IReadOnlySet<DateOnly> Done);

/// <param name="Days">Days in a row until yesterday.</param>
public sealed record StreakDetails(string? Name, int FirstAt, int Every, StreakTarget Target, ulong? ChannelId, bool Enabled, int Days);

/// <param name="TimeZone">Used when the server hasn't chosen one.</param>
public sealed record GetStreaksQuery(ulong GuildId, ulong UserId, string TimeZone) : IQuery<MyStreaks>;

public sealed record MyStreaks(DateOnly Today, IReadOnlyList<StreakState> Streaks);

/// <summary>Adds a streak, or changes one's own.</summary>
/// <param name="Id">Null for a new one.</param>
public sealed record SaveStreakCommand(ulong GuildId, ulong UserId, Guid? Id, StreakDetails Details, string TimeZone) : ICommand;

public sealed record RemoveStreakCommand(ulong GuildId, ulong UserId, Guid Id) : ICommand;

/// <summary>Says that today or yesterday is done, or isn't after all. The answer is the days in a row.</summary>
/// <param name="GuildId">Null from a private message, where the streak itself tells.</param>
public sealed record MarkStreakCommand(ulong? GuildId, ulong UserId, Guid Id, DateOnly Day, bool Done, string TimeZone) : ICommand<int>;

/// <summary>Sends the reminders that are due. Returns how many went out.</summary>
public sealed record RemindStreaksCommand(string TimeZone) : ICommand<int>;

public static class StreakRules
{
    public const int Most = 20;
    public const int MostDays = 10_000;
    /// <summary>The choices for minutes between reminders; 0 is one reminder a day.</summary>
    public static readonly int[] Intervals = [0, 15, 30, 60, 120, 180];

    /// <summary>Days in a row until today, or until yesterday while today isn't done.</summary>
    public static int Days(Streak streak, IReadOnlySet<DateOnly> done, DateOnly today)
    {
        var day = done.Contains(today) ? today : today.AddDays(-1);
        int days = 0;
        for (; day >= streak.StartDay && done.Contains(day); day = day.AddDays(-1))
            days++;
        // Every day since the member said how long it had gone on.
        return day < streak.StartDay ? days + streak.StartDays : days;
    }

    /// <summary>Whether a day that isn't done needs a reminder at <paramref name="now"/>.</summary>
    public static bool IsDue(Streak streak, DateTimeOffset now, TimeZoneInfo zone)
    {
        var local = TimeZoneInfo.ConvertTime(now, zone);
        var first = LocalTimes.ToInstant(local.Date.AddMinutes(streak.FirstAt), zone);
        if (now < first)
            return false;
        return streak.RemindedAt is not { } last || last < first || streak.Every > 0 && now - last >= TimeSpan.FromMinutes(streak.Every) - TimeSpan.FromSeconds(30);
    }
}

internal sealed class StreakHandlers(IStreakStore store, IGuildSettingsStore settings, IEnumerable<IStreakNotifier> notifiers, ISender sender, IClock clock) :
    IQueryHandler<GetStreaksQuery, MyStreaks>, ICommandHandler<SaveStreakCommand>, ICommandHandler<RemoveStreakCommand>, ICommandHandler<MarkStreakCommand, int>,
    ICommandHandler<RemindStreaksCommand, int>
{
    private static readonly ErrorDescriptor NoName = new("Streaks.Name", "Streaks_NoName");
    private static readonly ErrorDescriptor Wrong = new("Streaks.Wrong", "Streaks_Wrong");
    private static readonly ErrorDescriptor NoChannel = new("Streaks.Channel", "Streaks_NoChannel");
    private static readonly ErrorDescriptor TooMany = new("Streaks.TooMany", "Streaks_TooMany");
    private static readonly ErrorDescriptor Gone = new("Streaks.Gone", "Streaks_Gone");
    private static readonly ErrorDescriptor WrongDay = new("Streaks.Day", "Streaks_WrongDay");

    public async Task<Result<MyStreaks>> Handle(GetStreaksQuery query, CancellationToken cancellationToken)
    {
        var today = Today(await ZoneAsync(query.GuildId, query.TimeZone, cancellationToken));
        var streaks = await store.ListAsync(query.GuildId, query.UserId, cancellationToken);
        var days = await store.DaysAsync(streaks.Select(streak => streak.Id).ToArray(), cancellationToken);
        return new MyStreaks(today, streaks.Select(streak => State(streak, days[streak.Id], today)).ToArray());
    }

    public async Task<Result> Handle(SaveStreakCommand command, CancellationToken cancellationToken)
    {
        var details = command.Details;
        string name = string.Join(' ', (details.Name ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (name.Length is 0 or > 60)
            return Result.Failure(NoName);
        if (details.FirstAt is < 0 or >= 24 * 60 || !StreakRules.Intervals.Contains(details.Every) || !Enum.IsDefined(details.Target) || details.Days is < 0 or > StreakRules.MostDays)
            return Result.Failure(Wrong);
        if (details.Target == StreakTarget.Channel && details.ChannelId is null)
            return Result.Failure(NoChannel);
        var today = Today(await ZoneAsync(command.GuildId, command.TimeZone, cancellationToken));
        var channel = details.Target == StreakTarget.Channel ? details.ChannelId : null;
        if (command.Id is not { } id)
        {
            if ((await store.ListAsync(command.GuildId, command.UserId, cancellationToken)).Count >= StreakRules.Most)
                return Result.Failure(TooMany);
            await store.SaveAsync(new Streak(Guid.NewGuid(), command.GuildId, command.UserId, name, details.FirstAt, details.Every, details.Target, channel, details.Enabled,
                details.Days, today), cancellationToken);
            return Result.Success();
        }
        if (await OwnAsync(command.GuildId, command.UserId, id, cancellationToken) is not { } old)
            return Result.Failure(Gone);
        var done = (await store.DaysAsync([id], cancellationToken))[id].ToHashSet();
        bool same = StreakRules.Days(old, done.Where(day => day != today).ToHashSet(), today) == details.Days;
        await store.SaveAsync(old with
        {
            Name = name, FirstAt = details.FirstAt, Every = details.Every, Target = details.Target, ChannelId = channel, Enabled = details.Enabled,
            StartDays = same ? old.StartDays : details.Days, StartDay = same ? old.StartDay : today
        }, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(RemoveStreakCommand command, CancellationToken cancellationToken)
    {
        if (await OwnAsync(command.GuildId, command.UserId, command.Id, cancellationToken) is not { } streak)
            return Result.Failure(Gone);
        await store.RemoveAsync(streak.Id, cancellationToken);
        foreach (var notifier in notifiers)
            await notifier.RemoveAsync(streak, cancellationToken);
        return Result.Success();
    }

    public async Task<Result<int>> Handle(MarkStreakCommand command, CancellationToken cancellationToken)
    {
        if (await OwnAsync(command.GuildId, command.UserId, command.Id, cancellationToken) is not { } streak)
            return Result.Failure<int>(Gone);
        var zone = await ZoneAsync(streak.GuildId, command.TimeZone, cancellationToken);
        var today = Today(zone);
        // Yesterday too: a streak kept just before midnight is often marked after it.
        if (command.Day > today || command.Day < today.AddDays(-1) || command.Day < streak.StartDay)
            return Result.Failure<int>(WrongDay);
        await store.SetDayAsync(streak.Id, command.Day, command.Done, cancellationToken);
        int days = StreakRules.Days(streak, (await store.DaysAsync([streak.Id], cancellationToken))[streak.Id].ToHashSet(), today);
        // Yesterday's answer doesn't silence today's reminder.
        if (command.Done && streak is { Message: not null, RemindedAt: { } at } && command.Day >= DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(at, zone).DateTime))
        {
            foreach (var notifier in notifiers)
                await notifier.DoneAsync(streak, days, cancellationToken);
            // It stays as the day's record, so the next reminder doesn't remove it.
            await store.SetRemindedAsync(streak.Id, streak.RemindedAt, null, cancellationToken);
        }
        return days;
    }

    public async Task<Result<int>> Handle(RemindStreaksCommand command, CancellationToken cancellationToken)
    {
        if (notifiers.FirstOrDefault() is not { } notifier)
            return 0;
        var now = clock.UtcNow;
        int sent = 0;
        foreach (var server in (await store.EnabledAsync(cancellationToken)).GroupBy(streak => streak.GuildId))
        {
            var zone = await ZoneAsync(server.Key, command.TimeZone, cancellationToken);
            var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
            var due = server.Where(streak => StreakRules.IsDue(streak, now, zone)).ToArray();
            var days = await store.DaysAsync(due.Select(streak => streak.Id).ToArray(), cancellationToken);
            foreach (var waiting in due.Where(streak => !days[streak.Id].Contains(today)))
            {
                // Sending takes a while: the member may have changed or done it since.
                if (await store.FindAsync(waiting.Id, cancellationToken) is not { Enabled: true } streak || !StreakRules.IsDue(streak, now, zone))
                    continue;
                var state = State(streak, (await store.DaysAsync([streak.Id], cancellationToken))[streak.Id], today);
                // Do-not-disturb only puts it off: the first minute after it, the reminder comes.
                if (state.Done.Contains(today) || await sender.Send(new GetQuietUntilQuery(streak.UserId), cancellationToken) is { IsSuccess: true, Value: not null })
                    continue;
                var delivery = await notifier.RemindAsync(streak, state.Days, today, cancellationToken);
                if (delivery.Later)
                    continue;
                // Also when it couldn't be sent, so a closed private chat isn't tried every minute.
                await store.SetRemindedAsync(streak.Id, now, delivery.Message, cancellationToken);
                sent++;
            }
        }
        return sent;
    }

    private static StreakState State(Streak streak, IEnumerable<DateOnly> days, DateOnly today)
    {
        var done = days.ToHashSet();
        return new StreakState(streak, StreakRules.Days(streak, done, today), done);
    }

    private async Task<Streak?> OwnAsync(ulong? guildId, ulong userId, Guid id, CancellationToken cancellationToken) =>
        await store.FindAsync(id, cancellationToken) is { } streak && streak.UserId == userId && (guildId is null || streak.GuildId == guildId) ? streak : null;

    private async Task<TimeZoneInfo> ZoneAsync(ulong guildId, string other, CancellationToken cancellationToken) =>
        LocalTimes.FindZone((await settings.GetAsync(guildId, cancellationToken))?.TimeZoneId ?? other) ?? LocalTimes.FindZone(other) ?? TimeZoneInfo.Utc;

    private DateOnly Today(TimeZoneInfo zone) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.UtcNow, zone).DateTime);
}
