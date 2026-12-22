using HappyMix.Domain.Abstractions;
using HappyMix.Application.Abstractions.Guilds;
using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Events;
using HappyMix.Application.Plan;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="AllDates">Answers every remaining date of a repeating event.</param>
public sealed record EventAnswerInput([Required] bool? Going, bool AllDates = false);

/// <summary>A new event for a group or for chosen people. Times are HH:mm; an end at or before the start is on the next day.</summary>
/// <param name="RequestId">The same id again doesn't make a second event.</param>
/// <param name="TimeZone">The server's when missing.</param>
public sealed record NewEvent([Required] Guid? RequestId, Guid? GroupId, [MaxLength(ServerRules.MostInvitees)] IReadOnlyList<ulong>? People,
    [Required(AllowEmptyStrings = true), MaxLength(200)] string Title, [MaxLength(2000)] string? Description, [Required] DateOnly? Date,
    [Required, MaxLength(5)] string Start, [Required, MaxLength(5)] string End, [MaxLength(100)] string? TimeZone, EventRecurrence Recurrence,
    [MaxLength(7)] IReadOnlyList<DayOfWeek>? Weekdays, DateOnly? Until);

public sealed record EventOrganizer([Required] ulong? UserId);

/// <summary>How many dates changed.</summary>
public sealed record ChangedDates(int Dates);

/// <param name="Channels">The channels to choose from.</param>
public sealed record EventNotifications(EventChannelState State, IReadOnlyList<TextChannel> Channels);

/// <summary>The Events page: the list, one event, a new event, and what its organizer can do.</summary>
[Route("api/v1/servers/{guildId}/events")]
[ServerMember]
[ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
public sealed class EventsController(ISender sender, IDashboardDiscord discord) : ApiController
{
    [HttpGet("", Name = "getEvents")]
    public async Task<ActionResult<IReadOnlyList<PlanEvent>>> List(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetPlanEventsQuery(guildId, UserId), cancellationToken));

    /// <summary>Groups the member can invite.</summary>
    [HttpGet("groups", Name = "getEventGroups")]
    public async Task<ActionResult<IReadOnlyList<EventGroupOption>>> Groups(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetEventGroupsQuery(guildId, UserId), cancellationToken));

    [HttpGet("{eventId:guid}", Name = "getEvent")]
    public async Task<ActionResult<PlanEventDetails>> Details(ulong guildId, Guid eventId, DateOnly? date, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetPlanEventQuery(guildId, UserId, eventId, date), cancellationToken));

    [HttpPost("", Name = "createEvent")]
    public async Task<ActionResult<EventCreated>> Create(ulong guildId, NewEvent input, CancellationToken cancellationToken)
    {
        ulong[] people = [];
        if (input.GroupId is null)
        {
            // Only current human members of this server can be invited.
            var members = await discord.PeopleAsync(guildId, cancellationToken);
            people = (input.People ?? []).Where(id => members.GetValueOrDefault(id) is { InServer: true, IsBot: false }).Distinct().ToArray();
        }
        return Answer(await sender.Send(new CreateEventCommand(guildId, UserId, input.RequestId!.Value, input.GroupId, people, input.Title, input.Description,
            input.Date!.Value, input.Start, input.End, input.TimeZone, Host.DefaultTimeZone, input.Recurrence, input.Weekdays ?? [], input.Until), cancellationToken));
    }

    [HttpPut("{eventId:guid}/dates/{date}/answer", Name = "answerEvent")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> AnswerEvent(ulong guildId, Guid eventId, DateOnly date, EventAnswerInput answer, CancellationToken cancellationToken)
    {
        var result = await sender.Send(new RespondToEventCommand(guildId, UserId, eventId, date, answer.Going!.Value, answer.AllDates), cancellationToken);
        return result.IsSuccess ? NoContent() : Refused(result.Error);
    }

    /// <summary>People who said yes get a Discord message.</summary>
    [HttpPost("{eventId:guid}/dates/{date}/confirm", Name = "confirmEventDate")]
    public async Task<ActionResult<ChangedDates>> Confirm(ulong guildId, Guid eventId, DateOnly date, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new ConfirmEventCommand(guildId, UserId, eventId, date), cancellationToken), _ => new ChangedDates(1));

    [HttpPost("{eventId:guid}/confirm", Name = "confirmEventSeries")]
    public async Task<ActionResult<ChangedDates>> ConfirmSeries(ulong guildId, Guid eventId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new ConfirmEventSeriesCommand(guildId, UserId, eventId), cancellationToken), count => new ChangedDates(count));

    [HttpPost("{eventId:guid}/dates/{date}/cancel", Name = "cancelEventDate")]
    public async Task<ActionResult<ChangedDates>> Cancel(ulong guildId, Guid eventId, DateOnly date, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new CancelEventCommand(guildId, UserId, eventId, date), cancellationToken), count => new ChangedDates(count));

    [HttpPost("{eventId:guid}/cancel", Name = "cancelEventSeries")]
    public async Task<ActionResult<ChangedDates>> CancelSeries(ulong guildId, Guid eventId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new CancelEventCommand(guildId, UserId, eventId, null), cancellationToken), count => new ChangedDates(count));

    /// <summary>Hands the event over; the member stays invited, with a yes for every remaining date.</summary>
    [HttpPut("{eventId:guid}/organizer", Name = "setEventOrganizer")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Transfer(ulong guildId, Guid eventId, EventOrganizer organizer, CancellationToken cancellationToken)
    {
        var result = await sender.Send(new TransferEventCommand(guildId, UserId, eventId, organizer.UserId!.Value), cancellationToken);
        return result.IsSuccess ? NoContent() : Refused(result.Error);
    }

    /// <summary>What HappyMix posts about the event, for whoever manages it.</summary>
    [HttpGet("{eventId:guid}/notifications", Name = "getEventNotifications")]
    public async Task<ActionResult<EventNotifications>> Notifications(ulong guildId, Guid eventId, CancellationToken cancellationToken) =>
        await discord.EventPostsAsync(guildId, UserId, eventId, cancellationToken) is { } state
            ? new EventNotifications(state, await discord.VoteChannelsAsync(guildId, UserId, cancellationToken))
            : ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status404NotFound, "no-such-event");

    [HttpPut("{eventId:guid}/notifications", Name = "saveEventNotifications")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SaveNotifications(ulong guildId, Guid eventId, EventChannelPosts posts, bool create, CancellationToken cancellationToken) =>
        await discord.SaveEventPostsAsync(guildId, UserId, eventId, posts, create, cancellationToken) is { } problem ? Refused(new ErrorDescriptor("Event.Channel", problem)) : NoContent();

    /// <summary>The event follows its group again.</summary>
    [HttpDelete("{eventId:guid}/notifications", Name = "resetEventNotifications")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> ResetNotifications(ulong guildId, Guid eventId, CancellationToken cancellationToken) =>
        await discord.SaveEventPostsAsync(guildId, UserId, eventId, null, false, cancellationToken) is { } problem ? Refused(new ErrorDescriptor("Event.Channel", problem)) : NoContent();
}
