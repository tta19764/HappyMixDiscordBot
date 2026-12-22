using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Activity;
using HappyMix.Application.Guilds;
using HappyMix.Application.Plan;
using HappyMix.Application.Quiet;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

public sealed record WeekInput([Required, MaxLength(7)] IReadOnlyList<WeekdayHours> Days);

public sealed record DayInput([Required, MaxLength(12)] IReadOnlyList<HourSpan> Spans);

/// <summary>Do-not-disturb from one date to another: whole days, or the same hours (HH:mm) on each.</summary>
public sealed record QuietInput([Required] DateOnly? First, [Required] DateOnly? Last, [MaxLength(5)] string? Start, [MaxLength(5)] string? End);

public sealed record WorkInput([Required, MaxLength(7)] IReadOnlyList<DayOfWeek> Days, [Required, MaxLength(5)] string Start, [Required, MaxLength(5)] string End);

/// <summary>One day of the voice map: 24 averages in minutes a week, and whether the hour is a usual one.</summary>
public sealed record VoiceDay(DayOfWeek Day, IReadOnlyList<int> Minutes, IReadOnlyList<bool> Usual);

public sealed record VoiceRange(DayOfWeek Day, string Start, string End);

public sealed record VoiceWork(Guid Id, DayOfWeek Day, string Start, string End);

/// <summary>When a member is usually in voice, in the server's time zone, Monday first.</summary>
/// <param name="Steady">The weeks look alike; only then other members see it.</param>
/// <param name="Suggested">Hours to offer the owner instead of their usual week; empty when there is nothing to offer.</param>
/// <param name="WorkHours">Hours the owner works in voice; empty for everyone else.</param>
public sealed record VoiceMap(ulong UserId, bool IsOwner, bool HasData, int DaysCollected, int HoursCollected, bool Steady, int DaysNeeded, int HoursNeeded,
    IReadOnlyList<VoiceDay> Days, IReadOnlyList<VoiceRange> Suggested, IReadOnlyList<VoiceWork> WorkHours);

/// <summary>The Availability page: the usual week, single dates, everyone's hours, and the voice map.</summary>
[Route("api/v1/servers/{guildId}/availability")]
[ServerMember]
[ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
public sealed class AvailabilityController(ISender sender) : ApiController
{
    [HttpGet("week", Name = "getMyWeek")]
    public async Task<ActionResult<MyWeek>> Week(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetMyWeekQuery(guildId, UserId, Host.DefaultTimeZone), cancellationToken));

    [HttpPut("week", Name = "saveMyWeek")]
    public async Task<ActionResult<MyWeek>> SaveWeek(ulong guildId, WeekInput week, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new SaveMyWeekCommand(guildId, UserId, week.Days, Host.DefaultTimeZone), cancellationToken));

    [HttpGet("days", Name = "getMyDays")]
    public async Task<ActionResult<MyDays>> Days(ulong guildId, DateOnly? from, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetMyDaysQuery(guildId, UserId, from, Host.DefaultTimeZone), cancellationToken));

    [HttpPut("days/{date}", Name = "saveMyDay")]
    public async Task<ActionResult<DayHours>> SaveDay(ulong guildId, DateOnly date, DayInput day, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new SaveMyDayCommand(guildId, UserId, date, day.Spans, Host.DefaultTimeZone), cancellationToken));

    /// <summary>Back to the usual hours on the date.</summary>
    [HttpDelete("days/{date}", Name = "resetMyDay")]
    public async Task<ActionResult<DayHours>> ResetDay(ulong guildId, DateOnly date, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new SaveMyDayCommand(guildId, UserId, date, null, Host.DefaultTimeZone), cancellationToken));

    /// <summary>When a group, the chosen people or everyone are free on a date; the member is always in it.</summary>
    [HttpGet("board", Name = "getPlanBoard")]
    public async Task<ActionResult<PlanBoard>> Board(ulong guildId, Guid? groupId, [FromQuery, MaxLength(60)] ulong[]? people, DateOnly? date,
        CancellationToken cancellationToken) => Answer(await sender.Send(new GetPlanBoardQuery(guildId, UserId, groupId, people is { Length: > 0 } ? people : null, date,
            Host.DefaultTimeZone), cancellationToken));

    [HttpPost("quiet", Name = "addQuietDates")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> AddQuiet(ulong guildId, QuietInput input, CancellationToken cancellationToken)
    {
        bool whole = input.Start is null && input.End is null;
        return Done(await sender.Send(new AddQuietDatesCommand(UserId, input.First!.Value, input.Last!.Value, input.Start ?? "", input.End ?? "", whole,
            await ZoneAsync(guildId, cancellationToken)), cancellationToken));
    }

    [HttpDelete("quiet/{id:guid}", Name = "removeQuietDates")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RemoveQuiet(ulong guildId, Guid id, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RemoveQuietCommand(UserId, id), cancellationToken));

    /// <summary>The member's voice map, or someone else's once it is steady; administrators see everyone's.</summary>
    [HttpGet("voice", Name = "getVoiceMap")]
    public async Task<ActionResult<VoiceMap>> Voice(ulong guildId, ulong? memberId, CancellationToken cancellationToken)
    {
        string zone = await ZoneAsync(guildId, cancellationToken);
        return Answer(await sender.Send(new GetVoiceHabitsQuery(guildId, UserId, Member.Administrator, memberId ?? UserId, zone), cancellationToken), view =>
        {
            var week = Enumerable.Range(1, 7).Select(day => day % 7);
            return new VoiceMap(view.MemberId, view.IsOwner, view.Pattern.HasData, (int)view.Pattern.Days, (int)view.Pattern.Hours, view.Pattern.Consistent,
                VoiceHabits.MinDays, (int)VoiceHabits.MinHours,
                week.Select(day => new VoiceDay((DayOfWeek)day, view.Local[day].Select(minutes => (int)Math.Round(Math.Min(60, minutes))).ToArray(), view.Usual[day])).ToArray(),
                view.ShowSuggestion ? view.Suggested.Select(range => new VoiceRange(range.Day, Time(range.Start), Time(range.End))).ToArray() : [],
                view.WorkHours.OrderBy(range => ((int)range.Day + 6) % 7).ThenBy(range => range.Start)
                    .Select(range => new VoiceWork(range.Id, range.Day, Time(range.Start), Time(range.End))).ToArray());
        });
    }

    /// <summary>Replaces the usual week with the suggested hours.</summary>
    [HttpPost("voice/suggestion/accept", Name = "acceptVoiceSuggestion")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> AcceptSuggestion(ulong guildId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new ApplyVoiceSuggestionCommand(guildId, UserId, await ZoneAsync(guildId, cancellationToken)), cancellationToken));

    [HttpPost("voice/suggestion/dismiss", Name = "dismissVoiceSuggestion")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> DismissSuggestion(ulong guildId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new DismissVoiceSuggestionCommand(guildId, UserId), cancellationToken));

    [HttpPost("voice/work", Name = "addWorkHours")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> AddWork(ulong guildId, WorkInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new AddVoiceWorkHoursCommand(guildId, UserId, input.Days, input.Start, input.End, await ZoneAsync(guildId, cancellationToken)), cancellationToken));

    [HttpDelete("voice/work/{id:guid}", Name = "removeWorkHours")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RemoveWork(ulong guildId, Guid id, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RemoveVoiceWorkHoursCommand(guildId, UserId, id), cancellationToken));

    private IActionResult Done(Result result) => result.IsSuccess ? NoContent() : Refused(result.Error);

    private static string Time(TimeOnly time) => time.ToString("HH:mm", CultureInfo.InvariantCulture);

    private async Task<string> ZoneAsync(ulong guildId, CancellationToken cancellationToken) =>
        (await sender.Send(new GetGuildSettingsQuery(guildId), cancellationToken)).Value?.TimeZoneId ?? Host.DefaultTimeZone;
}
