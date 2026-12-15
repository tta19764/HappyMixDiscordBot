using System.Globalization;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Guilds;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Activity;

/// <summary>A member's voice heat map as one viewer may see it, in <see cref="TimeZone"/>.</summary>
public sealed record VoiceHabitsView(ulong MemberId, string TimeZone, double[][] Local, bool[][] Usual, VoicePattern Pattern,
    VoiceComparison? Comparison, bool ShowSuggestion, IReadOnlyList<WeeklyAvailability> Suggested, IReadOnlyList<VoiceWorkHours> WorkHours,
    bool IsOwner);

/// <summary>
/// The heat map of <paramref name="MemberId"/>: the member and administrators see it at once, everyone else once the pattern
/// is consistent. <paramref name="TimeZone"/> is the zone to show it in.
/// </summary>
public sealed record GetVoiceHabitsQuery(ulong GuildId, ulong ViewerId, bool ViewerIsAdmin, ulong MemberId, string TimeZone) : IQuery<VoiceHabitsView>;

/// <summary>Replaces the member's weekly hours with the ones their voice habits suggest.</summary>
public sealed record ApplyVoiceSuggestionCommand(ulong GuildId, ulong UserId, string TimeZone) : ICommand<int>;

/// <summary>"Not now" on the suggestion card: it's asked again after <see cref="VoiceHabits.AskAgainAfter"/>.</summary>
public sealed record DismissVoiceSuggestionCommand(ulong GuildId, ulong UserId) : ICommand;

/// <summary>Hours a member works in voice, on the chosen days, as "HH:mm".</summary>
public sealed record AddVoiceWorkHoursCommand(ulong GuildId, ulong UserId, IReadOnlyList<DayOfWeek> Days, string Start, string End, string TimeZone) : ICommand<int>;

public sealed record RemoveVoiceWorkHoursCommand(ulong GuildId, ulong UserId, Guid Id) : ICommand;

/// <summary>
/// The weekly check: members whose filled-in hours differ from their voice habits and are due a suggestion. Each one
/// returned is marked as suggested now (the caller sends the notices). Old voice minutes are dropped too.
/// </summary>
public sealed record CheckVoiceSuggestionsCommand : ICommand<IReadOnlyList<(ulong GuildId, ulong UserId)>>;

internal sealed class VoiceHabitHandlers(IVoiceHabitStore store, IAvailabilityStore availability, IAccountLinkStore accountLinks, IClock clock) :
    IQueryHandler<GetVoiceHabitsQuery, VoiceHabitsView>, ICommandHandler<ApplyVoiceSuggestionCommand, int>,
    ICommandHandler<DismissVoiceSuggestionCommand>, ICommandHandler<AddVoiceWorkHoursCommand, int>, ICommandHandler<RemoveVoiceWorkHoursCommand>,
    ICommandHandler<CheckVoiceSuggestionsCommand, IReadOnlyList<(ulong GuildId, ulong UserId)>>
{
    internal const int MaxWorkHours = 21;
    private static readonly ErrorDescriptor Hidden = new("Voice.Hidden", "Voice_Hidden");
    private static readonly ErrorDescriptor NothingToSuggest = new("Voice.Nothing", "Voice_NothingToSuggest");
    private static readonly ErrorDescriptor BadZone = new("Voice.Zone", "Choose a time zone.");
    private static readonly ErrorDescriptor BadHours = new("Voice.Hours", "Voice_WorkInvalid");

    private async Task<(ulong Member, VoicePattern Pattern)> PatternAsync(ulong guildId, ulong account, MemberLinks? links = null)
    {
        links ??= await accountLinks.LoadAsync(guildId);
        ulong member = links.Member(account);
        var now = clock.UtcNow;
        var minutes = await store.MinutesAsync(guildId, links.Accounts(member), now - VoiceHabits.Window);
        return (member, VoiceHabits.Pattern(minutes, now));
    }

    public async Task<Result<VoiceHabitsView>> Handle(GetVoiceHabitsQuery query, CancellationToken cancellationToken)
    {
        var links = await accountLinks.LoadAsync(query.GuildId);
        var (member, pattern) = await PatternAsync(query.GuildId, query.MemberId, links);
        bool owner = links.Same(query.ViewerId, member);
        if (!owner && !query.ViewerIsAdmin && !pattern.Consistent)
            return Result.Failure<VoiceHabitsView>(Hidden);
        var zone = LocalTimes.FindZone(query.TimeZone) ?? TimeZoneInfo.Utc;
        var now = clock.UtcNow;
        var weekly = await availability.ListWeeklyAsync(query.GuildId, member);
        var comparison = VoiceHabits.Compare(pattern, weekly, now);
        var last = owner ? await store.SuggestionAsync(query.GuildId, member, cancellationToken) : null;
        return Result.Success(new VoiceHabitsView(member, zone.Id, VoiceHabits.Local(pattern, zone, now), VoiceHabits.LocalUsual(pattern, zone, now), pattern,
            comparison, owner && VoiceHabits.ShowSuggestion(comparison, last, now), VoiceHabits.Suggest(pattern, zone, zone.Id, now),
            owner ? await store.WorkHoursAsync(query.GuildId, member, cancellationToken) : [], owner));
    }

    public async Task<Result<int>> Handle(ApplyVoiceSuggestionCommand command, CancellationToken cancellationToken)
    {
        if (LocalTimes.FindZone(command.TimeZone) is not { } zone)
            return Result.Failure<int>(BadZone);
        var (member, pattern) = await PatternAsync(command.GuildId, command.UserId);
        var now = clock.UtcNow;
        var suggested = VoiceHabits.Suggest(pattern, zone, command.TimeZone, now);
        if (!pattern.Consistent || suggested.Count == 0)
            return Result.Failure<int>(NothingToSuggest);
        // The whole week is replaced: clear every day first, so ranges crossing midnight don't clash with old ones.
        foreach (var day in Enum.GetValues<DayOfWeek>())
            await availability.RemoveWeeklyAsync(command.GuildId, member, day);
        foreach (var day in suggested.GroupBy(range => range.Day))
            await availability.ReplaceWeeklyDayAsync(command.GuildId, member, day.Key, command.TimeZone, day.ToArray());
        await store.SaveSuggestionAsync(new VoiceSuggestion(command.GuildId, member, now, now), cancellationToken);
        return Result.Success(suggested.Count);
    }

    public async Task<Result> Handle(DismissVoiceSuggestionCommand command, CancellationToken cancellationToken)
    {
        ulong member = (await accountLinks.LoadAsync(command.GuildId)).Member(command.UserId);
        var now = clock.UtcNow;
        var last = await store.SuggestionAsync(command.GuildId, member, cancellationToken);
        await store.SaveSuggestionAsync(new VoiceSuggestion(command.GuildId, member, last?.SuggestedAt ?? now, now), cancellationToken);
        return Result.Success();
    }

    public async Task<Result<int>> Handle(AddVoiceWorkHoursCommand command, CancellationToken cancellationToken)
    {
        if (LocalTimes.FindZone(command.TimeZone) is null)
            return Result.Failure<int>(BadZone);
        if (command.Days.Count == 0 || !TimeOnly.TryParseExact(command.Start, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var start)
            || !TimeOnly.TryParseExact(command.End, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var end) || start == end)
            return Result.Failure<int>(BadHours);
        ulong member = (await accountLinks.LoadAsync(command.GuildId)).Member(command.UserId);
        var saved = await store.WorkHoursAsync(command.GuildId, member, cancellationToken);
        var days = command.Days.Distinct().ToArray();
        if (saved.Count + days.Length > MaxWorkHours)
            return Result.Failure<int>(BadHours);
        foreach (var day in days)
            await store.AddWorkHoursAsync(new VoiceWorkHours(Guid.NewGuid(), command.GuildId, member, day, start, end, command.TimeZone), cancellationToken);
        return Result.Success(days.Length);
    }

    public async Task<Result> Handle(RemoveVoiceWorkHoursCommand command, CancellationToken cancellationToken)
    {
        ulong member = (await accountLinks.LoadAsync(command.GuildId)).Member(command.UserId);
        await store.RemoveWorkHoursAsync(command.GuildId, member, command.Id, cancellationToken);
        return Result.Success();
    }

    public async Task<Result<IReadOnlyList<(ulong GuildId, ulong UserId)>>> Handle(CheckVoiceSuggestionsCommand command, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        await store.PruneAsync(now - VoiceHabits.Window - TimeSpan.FromDays(7), cancellationToken);
        var due = new List<(ulong, ulong)>();
        foreach (var guild in (await store.MembersAsync(now - VoiceHabits.Window, cancellationToken)).GroupBy(item => item.GuildId))
        {
            var links = await accountLinks.LoadAsync(guild.Key);
            foreach (ulong member in links.Members(guild.Select(item => item.UserId)))
            {
                var weekly = await availability.ListWeeklyAsync(guild.Key, member);
                if (weekly.Count == 0)
                    continue;
                var (_, pattern) = await PatternAsync(guild.Key, member, links);
                if (VoiceHabits.Compare(pattern, weekly, now) is not { Differs: true }
                    || !VoiceHabits.ShouldNotify(await store.SuggestionAsync(guild.Key, member, cancellationToken), now))
                    continue;
                await store.SaveSuggestionAsync(new VoiceSuggestion(guild.Key, member, now, null), cancellationToken);
                due.Add((guild.Key, member));
            }
        }
        return Result.Success<IReadOnlyList<(ulong GuildId, ulong UserId)>>(due);
    }
}
