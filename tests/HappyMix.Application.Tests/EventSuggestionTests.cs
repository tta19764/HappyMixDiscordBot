using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Events;
using HappyMix.Bot.Interactions;

namespace HappyMix.Application.Tests;

public sealed class EventSuggestionTests
{
    private static readonly string[] EventCommands = ["cancel", "confirm", "respond", "show", "transfer"];
    private const ulong Organizer = 1, Guest = 2;
    private static readonly DateTimeOffset Now = new(2026, 12, 23, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void EachCommandSuggestsTheEventsAndDatesItCanUse()
    {
        // One date is over, one confirmed, one waiting, one canceled.
        var details = Event("Raid", Organizer, [Guest], (-1, OccurrenceStatus.Confirmed), (1, OccurrenceStatus.Confirmed), (2, OccurrenceStatus.Pending), (3, OccurrenceStatus.Canceled));
        Assert.Equal([24, 25], Days(details, "respond"));
        Assert.Equal([24, 25], Days(details, "cancel"));
        Assert.Equal([25], Days(details, "confirm"));

        Assert.Equal(["cancel", "confirm", "show", "transfer"], Commands(details, Organizer));
        Assert.Equal(["respond", "show"], Commands(details, Guest));
        // Nothing left to confirm.
        Assert.Equal(["cancel", "show", "transfer"], Commands(Event("Raid", Organizer, [Guest], (1, OccurrenceStatus.Confirmed)), Organizer));
        Assert.Equal(["show"], Commands(details with { Event = details.Event with { CanceledAt = Now } }, Organizer));
    }

    [Fact]
    public void LabelsShowTheNextDateInTheEventsTimeZoneAndFitDiscord()
    {
        var details = Event("Raid", Organizer, [Guest], (-1, OccurrenceStatus.Confirmed), (1, OccurrenceStatus.Pending));
        Assert.Equal("Raid · Thu 24 Dec 20:00–22:00", EventSuggestions.Label(details, Now));
        string label = EventSuggestions.Label(Event(new string('x', 100), Organizer, [], (1, OccurrenceStatus.Pending)), Now);
        Assert.Equal(DateSuggestions.LabelLength, label.Length);
        Assert.EndsWith("… · Thu 24 Dec 20:00–22:00", label, StringComparison.Ordinal);
        var window = new AvailabilityWindow(Guid.NewGuid(), Now.AddHours(8), Now.AddHours(13), true);
        Assert.Equal("Wed 23 Dec 22:00–03:00 · tentative", AvailabilityWindowAutocomplete.Label(window, TimeZoneInfo.FindSystemTimeZoneById("Europe/Kyiv")));
    }

    [Fact]
    public void ComingDaysAreFoundByNameOrDate()
    {
        var today = new DateOnly(2026, 12, 23);
        Assert.Equal(7, DateSuggestions.NextDays(today, 7, "").Count());
        Assert.Equal(("Thu 24 Dec · tomorrow", "2026-12-24"), Assert.Single(DateSuggestions.NextDays(today, 7, "tomo")));
        Assert.Equal("2026-12-26", Assert.Single(DateSuggestions.NextDays(today, 7, "2026-12-26")).Value);
    }

    private static int[] Days(EventDetails details, string command) => EventSuggestions.Dates(details, command, Now).Select(item => item.Date.Day).ToArray();

    private static string[] Commands(EventDetails details, ulong viewer) => EventCommands
        .Where(command => EventSuggestions.Events(new MemberEvents(viewer, [details]), command, Now).Any()).ToArray();

    private static EventDetails Event(string title, ulong organizer, ulong[] invitees, params (int Day, OccurrenceStatus Status)[] dates)
    {
        var id = Guid.NewGuid();
        // 18:00 UTC is 20:00 in Kyiv in winter.
        var first = new DateTimeOffset(2026, 12, 23, 18, 0, 0, TimeSpan.Zero);
        return new EventDetails(new GuildEvent(id, 1, organizer, null, title, null, "Europe/Kyiv", new DateOnly(2026, 12, 22), new TimeOnly(20, 0), 120,
                EventRecurrence.Daily, [], new DateOnly(2026, 12, 31), Now, null), invitees,
            dates.Select(date => new EventOccurrence(id, DateOnly.FromDateTime(first.AddDays(date.Day).Date), first.AddDays(date.Day), first.AddDays(date.Day).AddHours(2), date.Status, null, null)).ToArray(),
            [], []);
    }
}
