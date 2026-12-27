using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Calendar;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Application.Calendar;
using HappyMix.Application.Guilds;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="Id">For HappyMix's own celebrations also the key of their name and explanation.</param>
/// <param name="Name">Only of one that a member added.</param>
/// <param name="Year">The only year an added one is in; null for every year.</param>
/// <param name="CanChange">The reader may change or remove it.</param>
public sealed record CelebrationCard(string Id, CelebrationKind Kind, DateOnly Date, bool Shown, string? Name, string? About, ulong? AddedBy, int Month, int Day, int? Year, bool CanChange);

public sealed record CalendarBirthday(ulong UserId, DateOnly Date);

/// <param name="To">The last day of it.</param>
public sealed record VacationCard(Guid Id, ulong UserId, DateOnly From, DateOnly To, string? Note);

/// <param name="Today">In the server's time zone.</param>
public sealed record CalendarView(DateOnly Today, IReadOnlyList<CelebrationCard> Celebrations, IReadOnlyList<CalendarBirthday> Birthdays, IReadOnlyList<VacationCard> Vacations);

/// <param name="Name">The group's name; null for one's own list.</param>
public sealed record CalendarReleaseList(Guid GroupId, string? Name);

/// <summary>What of one title comes out on one day.</summary>
/// <param name="Id">One for each title, day and season or run of episodes.</param>
/// <param name="Source">The catalog the title is in, with its id there.</param>
/// <param name="Kind">series, anime or film.</param>
/// <param name="Date">In the server's time zone.</param>
/// <param name="At">Null when only the day is known.</param>
/// <param name="Season">Only of a series.</param>
/// <param name="First">The first episode of that day. Null for a film, and when only the start of a season or an anime is known.</param>
/// <param name="Last">The last one; the same as <paramref name="First"/> for a single episode.</param>
/// <param name="Lists">The reader's lists that have the title, one's own first.</param>
/// <param name="TitleUk">An anime's title in Ukrainian; null while nobody has translated it.</param>
/// <param name="TitleRu">An anime's title in Russian; null while nobody has translated it.</param>
public sealed record CalendarRelease(string Id, string Source, string ExternalId, string Kind, string Title, string? Url, string? ImageUrl, DateOnly Date, DateTimeOffset? At,
    int? Season, int? First, int? Last, IReadOnlyList<CalendarReleaseList> Lists, string? TitleUk, string? TitleRu);

/// <param name="Vacations">Those that go on now or are to come.</param>
public sealed record VacationList(DateOnly Today, IReadOnlyList<VacationCard> Vacations);

/// <param name="Year">Null for every year.</param>
public sealed record CelebrationInput([Required, StringLength(60)] string Name, [StringLength(300)] string? About, int Month, int Day, int? Year);

public sealed record CelebrationShown(bool Shown);

public sealed record VacationInput(DateOnly From, DateOnly To, [StringLength(100)] string? Note);

/// <summary>The server's calendar: celebrations, members' birthdays and vacations.</summary>
[Route("api/v1/servers/{guildId}/calendar")]
[ServerMember]
[Tags("Calendar")]
public sealed class CalendarController(ISender sender, IDashboardDiscord discord, IBirthdayStore birthdays, TimeProvider clock) : ApiController
{
    private const int MostDays = 62;

    /// <summary>Everything from one day to another, both included; at most two months.</summary>
    [HttpGet(Name = "getCalendar")]
    public async Task<ActionResult<CalendarView>> Get(ulong guildId, DateOnly from, DateOnly to, CancellationToken cancellationToken)
    {
        if (IsBad(from, to))
            return Refused(BadRange);
        var people = await MembersAsync(guildId, cancellationToken);
        var celebrations = (await sender.Send(new GetCelebrationsQuery(guildId, from, to), cancellationToken)).Value;
        var vacations = (await sender.Send(new GetVacationsQuery(guildId, from, to), cancellationToken)).Value;
        var born = (await birthdays.ListForAsync(people, cancellationToken)).Select(birthday => new CalendarBirthday(birthday.UserId, birthday.Next(from)))
            .Where(birthday => birthday.Date <= to).OrderBy(birthday => birthday.Date).ToArray();
        return new CalendarView(await TodayAsync(guildId, cancellationToken), celebrations.Select(Card).ToArray(), born,
            vacations.Where(vacation => people.Contains(vacation.UserId)).Select(Card).ToArray());
    }

    /// <summary>
    /// Episodes, seasons and films from one's own watchlist and those of one's groups, from one day to another, both
    /// included; at most two months. Each person gets their own, and titles without a known date are missing.
    /// </summary>
    [HttpGet("releases", Name = "getCalendarReleases")]
    public async Task<ActionResult<IReadOnlyList<CalendarRelease>>> Releases(ulong guildId, DateOnly from, DateOnly to, CancellationToken cancellationToken)
    {
        if (IsBad(from, to))
            return Refused(BadRange);
        var releases = (await sender.Send(new GetWatchedReleasesQuery(guildId, UserId, from, to, await ZoneAsync(guildId, cancellationToken)), cancellationToken)).Value;
        return Ok(releases.Select(release =>
        {
            var item = release.Item;
            return new CalendarRelease($"{item.Source}-{item.ExternalId}-{release.Date:yyyyMMdd}-{release.Season}-{release.First}", item.Source!, item.ExternalId!, item.Kind, item.Title,
                item.Url, item.ImageUrl, release.Date, release.At, release.Season, release.First, release.Last, release.Lists.Select(list => new CalendarReleaseList(list.GroupId, list.Name)).ToArray(),
                release.Names?.Ukrainian, release.Names?.Russian);
        }).ToArray());
    }

    /// <summary>Every celebration with its next date, also those turned off.</summary>
    [HttpGet("celebrations", Name = "getCelebrations")]
    public async Task<ActionResult<IReadOnlyList<CelebrationCard>>> Celebrations(ulong guildId, CancellationToken cancellationToken) =>
        Ok((await sender.Send(new GetAllCelebrationsQuery(guildId, await TodayAsync(guildId, cancellationToken)), cancellationToken)).Value.Select(Card).ToArray());

    [HttpPost("celebrations", Name = "addCelebration")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public Task<IActionResult> Add(ulong guildId, CelebrationInput input, CancellationToken cancellationToken) => SaveAsync(guildId, null, input, cancellationToken);

    /// <summary>Changes a celebration one added; administrators may change any added one.</summary>
    [HttpPut("celebrations/{id:guid}", Name = "saveCelebration")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public Task<IActionResult> Change(ulong guildId, Guid id, CelebrationInput input, CancellationToken cancellationToken) => SaveAsync(guildId, id, input, cancellationToken);

    [HttpDelete("celebrations/{id:guid}", Name = "removeCelebration")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Remove(ulong guildId, Guid id, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RemoveCelebrationCommand(guildId, UserId, Member.Administrator, id), cancellationToken));

    /// <summary>Turns a celebration on or off for the whole server.</summary>
    [HttpPut("celebrations/{id}/shown", Name = "showCelebration")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Show(ulong guildId, [MaxLength(40)] string id, CelebrationShown input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new ShowCelebrationCommand(guildId, id, input.Shown), cancellationToken));

    [HttpGet("vacations", Name = "getVacations")]
    public async Task<ActionResult<VacationList>> Vacations(ulong guildId, CancellationToken cancellationToken)
    {
        var today = await TodayAsync(guildId, cancellationToken);
        var people = await MembersAsync(guildId, cancellationToken);
        var all = (await sender.Send(new GetVacationsQuery(guildId, today, DateOnly.MaxValue), cancellationToken)).Value;
        return new VacationList(today, all.Where(vacation => people.Contains(vacation.UserId)).Select(Card).ToArray());
    }

    /// <summary>Adds one's own vacation.</summary>
    [HttpPost("vacations", Name = "addVacation")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> AddVacation(ulong guildId, VacationInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SaveVacationCommand(guildId, UserId, null, input.From, input.To, input.Note, await TodayAsync(guildId, cancellationToken)), cancellationToken));

    [HttpPut("vacations/{id:guid}", Name = "saveVacation")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> ChangeVacation(ulong guildId, Guid id, VacationInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SaveVacationCommand(guildId, UserId, id, input.From, input.To, input.Note, await TodayAsync(guildId, cancellationToken)), cancellationToken));

    /// <summary>Removes one's own vacation; administrators may remove any.</summary>
    [HttpDelete("vacations/{id:guid}", Name = "removeVacation")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RemoveVacation(ulong guildId, Guid id, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RemoveVacationCommand(guildId, UserId, Member.Administrator, id), cancellationToken));

    private async Task<IActionResult> SaveAsync(ulong guildId, Guid? id, CelebrationInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SaveCelebrationCommand(guildId, UserId, Member.Administrator, id, input.Name, input.About, input.Month, input.Day, input.Year), cancellationToken));

    private static readonly ErrorDescriptor BadRange = new("Calendar.Range", "Calendar_BadRange");

    private static bool IsBad(DateOnly from, DateOnly to) => to < from || to.DayNumber - from.DayNumber >= MostDays || from.Year < 1900 || to.Year > 2099;

    private async Task<TimeZoneInfo> ZoneAsync(ulong guildId, CancellationToken cancellationToken) =>
        LocalTimes.FindZone((await sender.Send(new GetGuildSettingsQuery(guildId), cancellationToken)).Value?.TimeZoneId ?? Host.DefaultTimeZone) ?? TimeZoneInfo.Utc;

    private async Task<DateOnly> TodayAsync(ulong guildId, CancellationToken cancellationToken) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), await ZoneAsync(guildId, cancellationToken)).DateTime);

    private async Task<HashSet<ulong>> MembersAsync(ulong guildId, CancellationToken cancellationToken) =>
        (await discord.PeopleAsync(guildId, cancellationToken)).Where(entry => entry.Value is { InServer: true, IsBot: false }).Select(entry => entry.Key).ToHashSet();

    private IActionResult Done(Result result) => result.IsFailure ? Refused(result.Error) : NoContent();

    private CelebrationCard Card(DatedCelebration item) => new(item.Id, item.Kind, item.Date, item.Shown, item.Own?.Name, item.Own?.About, item.Own?.AddedBy,
        item.Own?.Month ?? item.Date.Month, item.Own?.Day ?? item.Date.Day, item.Own?.Year, item.Own is { } own && (Member.Administrator || own.AddedBy == UserId));

    private static VacationCard Card(Vacation vacation) => new(vacation.Id, vacation.UserId, vacation.From, vacation.To, vacation.Note);
}
