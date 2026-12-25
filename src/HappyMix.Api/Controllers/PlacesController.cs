using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Places;
using HappyMix.Application.Guilds;
using HappyMix.Application.Places;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="With">Members who were there too.</param>
public sealed record VisitCard(Guid Id, ulong UserId, DateOnly Day, int Stars, string? Text, IReadOnlyList<ulong> With);

/// <param name="Price">From 1 (cheap) to 4 (very expensive); null when nobody said.</param>
/// <param name="Link">Opens the place itself in Google Maps; null when it was added without a link.</param>
/// <param name="Stars">What the visits give it together; null without visits.</param>
/// <param name="Visits">The latest first.</param>
/// <param name="CanChange">The reader may change it.</param>
/// <param name="CanRemove">The reader may remove it: an administrator, or who added it while nobody else has a visit there.</param>
public sealed record PlaceCard(Guid Id, string Name, PlaceKind Kind, int? Price, double Latitude, double Longitude, ulong AddedBy, double? Stars,
    string? Link, IReadOnlyList<VisitCard> Visits, bool CanChange, bool CanRemove);

/// <param name="Price">From 1 (cheap) to 4 (very expensive), or null.</param>
/// <param name="Link">A Google Maps link of the place; other links aren't kept.</param>
public sealed record PlaceInput([Required, StringLength(80)] string Name, PlaceKind Kind, int? Price, double Latitude, double Longitude,
    [StringLength(GoogleMapsLink.MaxLength)] string? Link = null);

public sealed record VisitInput(DateOnly Day, int Stars, [StringLength(1000)] string? Text, [MaxLength(20)] IReadOnlyList<ulong>? With);

public sealed record NewPlaceInput([Required] PlaceInput Place, [Required] VisitInput Visit);

public sealed record PlaceAdded(Guid Id);

/// <param name="Text">A Google Maps link, coordinates, a name or an address.</param>
public sealed record PlaceSearch([Required, StringLength(2000, MinimumLength = 2)] string Text);

/// <summary>The server's map: places members have visited, with their reviews. Everyone on the server sees all of it.</summary>
[Route("api/v1/servers/{guildId}/places")]
[ServerMember]
[Tags("Places")]
public sealed class PlacesController(ISender sender, IDashboardDiscord discord, TimeProvider clock) : ApiController
{
    [HttpGet(Name = "getPlaces")]
    public async Task<ActionResult<IReadOnlyList<PlaceCard>>> Get(ulong guildId, CancellationToken cancellationToken)
    {
        var people = await MembersAsync(guildId, cancellationToken);
        return Ok((await sender.Send(new GetPlacesQuery(guildId), cancellationToken)).Value.Select(item => Card(item, people)).ToArray());
    }

    /// <summary>Finds places by a Google Maps link, coordinates, a name or an address. Names are looked up in OpenStreetMap.</summary>
    [HttpPost("find", Name = "findPlaces")]
    public async Task<ActionResult<IReadOnlyList<FoundPlace>>> Find(ulong guildId, PlaceSearch search, CancellationToken cancellationToken)
    {
        var found = await sender.Send(new FindPlacesQuery(search.Text, CultureInfo.CurrentUICulture.TwoLetterISOLanguageName), cancellationToken);
        return found.IsFailure ? Refused(found.Error) : Ok(found.Value);
    }

    /// <summary>Adds a place with one's own visit to it.</summary>
    [HttpPost(Name = "addPlace")]
    public async Task<ActionResult<PlaceAdded>> Add(ulong guildId, NewPlaceInput input, CancellationToken cancellationToken)
    {
        var added = await sender.Send(new AddPlaceCommand(guildId, UserId, Details(input.Place), await DetailsAsync(guildId, input.Visit, cancellationToken),
            await TodayAsync(guildId, cancellationToken)), cancellationToken);
        return added.IsFailure ? Refused(added.Error) : new PlaceAdded(added.Value);
    }

    /// <summary>Changes a place one added; administrators may change any.</summary>
    [HttpPut("{id:guid}", Name = "savePlace")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Change(ulong guildId, Guid id, PlaceInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new ChangePlaceCommand(guildId, UserId, Member.Administrator, id, Details(input)), cancellationToken));

    /// <summary>Removes a place one added while nobody else has a visit there; administrators may remove any.</summary>
    [HttpDelete("{id:guid}", Name = "removePlace")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Remove(ulong guildId, Guid id, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RemovePlaceCommand(guildId, UserId, Member.Administrator, id), cancellationToken));

    [HttpPost("{id:guid}/visits", Name = "addVisit")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> AddVisit(ulong guildId, Guid id, VisitInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new AddVisitCommand(guildId, UserId, id, await DetailsAsync(guildId, input, cancellationToken), await TodayAsync(guildId, cancellationToken)), cancellationToken));

    /// <summary>Changes one's own visit.</summary>
    [HttpPut("visits/{id:guid}", Name = "saveVisit")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> ChangeVisit(ulong guildId, Guid id, VisitInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new ChangeVisitCommand(guildId, UserId, id, await DetailsAsync(guildId, input, cancellationToken), await TodayAsync(guildId, cancellationToken)), cancellationToken));

    /// <summary>Removes one's own visit; administrators may remove any.</summary>
    [HttpDelete("visits/{id:guid}", Name = "removeVisit")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RemoveVisit(ulong guildId, Guid id, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RemoveVisitCommand(guildId, UserId, Member.Administrator, id), cancellationToken));

    /// <summary>Takes oneself off someone else's visit, for good.</summary>
    [HttpDelete("visits/{id:guid}/me", Name = "leaveVisit")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> LeaveVisit(ulong guildId, Guid id, CancellationToken cancellationToken) =>
        Done(await sender.Send(new LeaveVisitCommand(guildId, UserId, id), cancellationToken));

    private static PlaceDetails Details(PlaceInput input) => new(input.Name, input.Kind, input.Price, input.Latitude, input.Longitude, input.Link);

    /// <summary>Only people of the server can have been there too.</summary>
    private async Task<VisitDetails> DetailsAsync(ulong guildId, VisitInput input, CancellationToken cancellationToken)
    {
        var people = input.With is { Count: > 0 } ? await MembersAsync(guildId, cancellationToken) : [];
        return new VisitDetails(input.Day, input.Stars, input.Text, (input.With ?? []).Where(people.Contains).ToArray());
    }

    private async Task<DateOnly> TodayAsync(ulong guildId, CancellationToken cancellationToken)
    {
        string zone = (await sender.Send(new GetGuildSettingsQuery(guildId), cancellationToken)).Value?.TimeZoneId ?? Host.DefaultTimeZone;
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), LocalTimes.FindZone(zone) ?? TimeZoneInfo.Utc).DateTime);
    }

    private async Task<HashSet<ulong>> MembersAsync(ulong guildId, CancellationToken cancellationToken) =>
        (await discord.PeopleAsync(guildId, cancellationToken)).Where(entry => entry.Value is { InServer: true, IsBot: false }).Select(entry => entry.Key).ToHashSet();

    private IActionResult Done(Result result) => result.IsFailure ? Refused(result.Error) : NoContent();

    /// <summary>Visits of people who left the server aren't shown.</summary>
    private PlaceCard Card(VisitedPlace item, HashSet<ulong> people)
    {
        var place = item.Place;
        var visits = item.Visits.Where(visit => people.Contains(visit.UserId))
            .Select(visit => new VisitCard(visit.Id, visit.UserId, visit.Day, visit.Stars, visit.Text, visit.With.Where(people.Contains).ToArray())).ToArray();
        bool mine = place.AddedBy == UserId;
        return new PlaceCard(place.Id, place.Name, place.Kind, place.Price, place.Latitude, place.Longitude, place.AddedBy,
            visits.Length == 0 ? null : Math.Round(visits.Average(visit => visit.Stars), 1), place.Link, visits, Member.Administrator || mine,
            Member.Administrator || mine && item.Visits.All(visit => visit.UserId == UserId));
    }
}
