using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Events;
using HappyMix.Application.Guilds;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Plan;

/// <summary>One date of an event in the member's list. <see cref="Going"/> starts with the organizer; <see cref="Mine"/> is null without an answer.</summary>
public sealed record PlanEvent(Guid EventId, DateOnly Date, string Title, DateTimeOffset Start, DateTimeOffset End, Guid? GroupId, string? GroupName,
    ulong OrganizerId, bool IsOrganizer, bool? Mine, OccurrenceStatus Status, EventRecurrence Recurrence, IReadOnlyList<ulong> Going, int Invited);

/// <summary>Dates of the next two weeks the member is invited to or organizes; an event with none has its next date.</summary>
public sealed record GetPlanEventsQuery(ulong GuildId, ulong UserId) : IQuery<IReadOnlyList<PlanEvent>>;

public sealed record PlanEventDate(DateOnly Date, DateTimeOffset Start, DateTimeOffset End, OccurrenceStatus Status, int Going, bool? Mine);

/// <param name="Answer">Null without an answer.</param>
/// <param name="Withdrawn">Said yes first, then no.</param>
/// <param name="AfterConfirmation">Withdrew after the date was confirmed.</param>
/// <param name="NotDelivered">Discord didn't take the invitation message, for the organizer.</param>
public sealed record PlanEventPerson(ulong UserId, bool? Answer, bool Withdrawn, bool AfterConfirmation, bool NotDelivered);

/// <summary>An event with the answers for <see cref="Date"/> and its other dates.</summary>
public sealed record PlanEventDetails(Guid EventId, string Title, string? Description, Guid? GroupId, string? GroupName, ulong OrganizerId,
    bool IsOrganizer, bool IsInvited, string TimeZone, EventRecurrence Recurrence, IReadOnlyList<DayOfWeek> Weekdays, DateOnly? Until,
    PlanEventDate Date, IReadOnlyList<PlanEventPerson> People, IReadOnlyList<PlanEventDate> Dates);

/// <param name="Date">The date to show; the next one when it is missing or unknown.</param>
public sealed record GetPlanEventQuery(ulong GuildId, ulong UserId, Guid EventId, DateOnly? Date) : IQuery<PlanEventDetails>;

internal sealed class PlanEventHandlers(ISender sender, IClock clock) : IQueryHandler<GetPlanEventsQuery, IReadOnlyList<PlanEvent>>,
    IQueryHandler<GetPlanEventQuery, PlanEventDetails>
{
    private static readonly TimeSpan Window = TimeSpan.FromDays(14);
    private const int MaxDates = 40;
    private static readonly ErrorDescriptor NotFound = new("Event.NotFound", "That event doesn't exist or you aren't invited to it");

    public async Task<Result<IReadOnlyList<PlanEvent>>> Handle(GetPlanEventsQuery query, CancellationToken cancellationToken)
    {
        var mine = (await sender.Send(new GetMemberEventsQuery(query.GuildId, query.UserId), cancellationToken)).Value;
        var groups = await GroupsAsync(query.GuildId, query.UserId, cancellationToken);
        var now = clock.UtcNow;
        var rows = new List<PlanEvent>();
        foreach (var details in mine.Events)
        {
            bool organizer = details.Event.OrganizerId == mine.ViewerId;
            // Cancelled dates stay in the list only for people who were going, until the time passes.
            var dates = details.Occurrences.Where(item => item.End > now && (item.Status != OccurrenceStatus.Canceled
                || Answer(details, item.Date, mine.ViewerId) == true)).OrderBy(item => item.Start).ToArray();
            var soon = dates.Where(item => item.Start <= now + Window).ToArray();
            foreach (var item in soon.Length > 0 ? soon : dates.Take(1))
                rows.Add(new PlanEvent(details.Event.Id, item.Date, details.Event.Title, item.Start, item.End, details.Event.GroupId,
                    details.Event.GroupId is { } id ? groups.GetValueOrDefault(id) : null, details.Event.OrganizerId, organizer,
                    organizer ? true : Answer(details, item.Date, mine.ViewerId), item.Status, details.Event.Recurrence, Going(details, item.Date),
                    details.Invitees.Append(details.Event.OrganizerId).Distinct().Count()));
        }
        return rows.OrderBy(row => row.Start).ToArray();
    }

    public async Task<Result<PlanEventDetails>> Handle(GetPlanEventQuery query, CancellationToken cancellationToken)
    {
        var found = await sender.Send(new GetEventQuery(query.GuildId, query.UserId, query.EventId), cancellationToken);
        if (found.IsFailure || found.Value.Details.Occurrences.Count == 0)
            return Result.Failure<PlanEventDetails>(NotFound);
        var view = found.Value;
        var details = view.Details;
        var saved = details.Event;
        var now = clock.UtcNow;
        var shown = details.Occurrences.FirstOrDefault(item => item.Date == query.Date)
            ?? details.Occurrences.FirstOrDefault(item => item.End > now && item.Status != OccurrenceStatus.Canceled)
            ?? details.Occurrences.FirstOrDefault(item => item.End > now) ?? details.Occurrences[^1];
        var answers = details.Responses.Where(item => item.Date == shown.Date).ToLookup(item => item.UserId);
        var failed = view.IsOrganizer ? details.Deliveries.Where(item => item.Date == shown.Date && item.Kind == EventNotificationKind.Invite && item.Failed)
            .Select(item => item.UserId).ToHashSet() : [];
        PlanEventDate Date(EventOccurrence item) => new(item.Date, item.Start, item.End, item.Status, Going(details, item.Date).Length,
            view.IsOrganizer ? true : Answer(details, item.Date, view.ViewerId));
        var people = details.Invitees.Where(id => id != saved.OrganizerId).Select(id =>
        {
            var answer = answers[id].FirstOrDefault();
            return new PlanEventPerson(id, answer?.Accepted, answer?.Withdrawn == true,
                answer?.Withdrawn == true && shown.ConfirmedAt is { } confirmed && answer.At > confirmed, failed.Contains(id));
        }).Prepend(new PlanEventPerson(saved.OrganizerId, true, false, false, false)).ToArray();
        return new PlanEventDetails(saved.Id, saved.Title, saved.Description, saved.GroupId,
            saved.GroupId is { } group ? (await GroupsAsync(query.GuildId, query.UserId, cancellationToken)).GetValueOrDefault(group) : null,
            saved.OrganizerId, view.IsOrganizer, view.IsInvitee, saved.TimeZone, saved.Recurrence, saved.Weekdays, saved.Until, Date(shown), people,
            details.Occurrences.Where(item => item.End > now || item.Date == shown.Date).Take(MaxDates).Select(Date).ToArray());
    }

    private static bool? Answer(EventDetails details, DateOnly date, ulong user) =>
        details.Responses.FirstOrDefault(item => item.UserId == user && item.Date == date)?.Accepted;

    private static ulong[] Going(EventDetails details, DateOnly date) => details.Responses.Where(item => item.Date == date && item.Accepted
        && details.Invitees.Contains(item.UserId)).Select(item => item.UserId).Prepend(details.Event.OrganizerId).Distinct().ToArray();

    private async Task<Dictionary<Guid, string>> GroupsAsync(ulong guildId, ulong userId, CancellationToken cancellationToken) =>
        (await sender.Send(new GetEventGroupsQuery(guildId, userId), cancellationToken)).Value.ToDictionary(group => group.Id, group => group.Name);
}
