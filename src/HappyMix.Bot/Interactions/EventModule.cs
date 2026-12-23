using System.Globalization;
using Discord;
using Discord.Interactions;
using Discord.WebSocket;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Events;
using HappyMix.Infrastructure.PandaScore;
using MediatR;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Interactions;

[Group("event", "Create events, respond to invitations, and manage your plans.")]
[RequireContext(ContextType.Guild)]
public sealed class EventModule(ISender sender, IClock clock, IOptions<PandaScoreOptions> options)
    : InteractionModuleBase<SocketInteractionContext>
{
    [SlashCommand("list", "List your events and invitations with their next date.")]
    public async Task ListAsync([MinValue(1)] int page = 1)
    {
        await DeferAsync(ephemeral: true);
        var result = await sender.Send(new GetMemberEventsQuery(Context.Guild.Id, Context.User.Id));
        var lines = result.Value.Events.Skip((page - 1) * 10).Take(10).Select(details =>
        {
            string line = $"**{Format.Sanitize(details.Event.Title)}**";
            if (EventSuggestions.Next(details, clock.UtcNow) is { } next)
                line += $" · <t:{next.Start.ToUnixTimeSeconds()}:f> · {next.Status} · {EventRules.Count(details, next.Date).Accepted} going";
            return line + (details.Event.OrganizerId == result.Value.ViewerId ? " · yours" : "");
        });
        await ReplyAsync(string.Join("\n", lines.DefaultIfEmpty("No events on this page.")));
    }

    [SlashCommand("show", "Show event dates and response counts.")]
    public async Task ShowAsync([Summary("event", "The event."), Autocomplete<EventAutocomplete>] string id, [MinValue(1)] int page = 1)
    {
        if (!Guid.TryParse(id, out var eventId))
        {
            await RespondAsync(PickEvent, ephemeral: true);
            return;
        }
        await DeferAsync(ephemeral: true);
        var result = await sender.Send(new GetEventQuery(Context.Guild.Id, Context.User.Id, eventId));
        if (result.IsFailure)
        {
            await ReplyAsync(result.Error.Description);
            return;
        }

        var details = result.Value.Details;
        var lines = details.Occurrences.OrderBy(item => item.Date).Skip((page - 1) * 10).Take(10).Select(item =>
        {
            var count = EventRules.Count(details, item.Date);
            return $"`{item.Date:yyyy-MM-dd}` · <t:{item.Start.ToUnixTimeSeconds()}:f> · {item.Status} · {count.Accepted} going";
        });
        await ReplyAsync($"**{Format.Sanitize(details.Event.Title)}**\n{string.Join("\n", lines.DefaultIfEmpty("No dates on this page."))}");
    }

    [SlashCommand("create", "Plan an event for a group or selected server members.")]
    public async Task CreateAsync([Summary(description: "What you are planning.")] string title, [Autocomplete<NextDaysAutocomplete>, Summary(description: "The first date: pick one or type YYYY-MM-DD.")] string date,
        [Summary(description: "Local time, e.g. 19:30.")] string start,
        [Summary(description: "Local end time, e.g. 22:30.")] string end,
        [Autocomplete<EventGroupAutocomplete>, Summary(description: "The group to invite. Leave it empty to invite people instead.")] string? group = null,
        [Summary(description: "People to invite instead of a group: @mention each of them.")] string? people = null,
        [Autocomplete<AvailabilityTimeZoneAutocomplete>, Summary(description: "The time zone; the server's when empty.")] string? timezone = null,
        [Summary(description: "How often it repeats.")] EventRecurrence repeat = EventRecurrence.Once,
        [Summary(description: "Comma-separated weekday names, e.g. Monday,Wednesday,Friday.")] string? weekdays = null,
        [Summary(description: "Last date for a repeating event, YYYY-MM-DD.")] string? until = null,
        [Summary(description: "Details for the people you invite (optional).")] string? description = null)
    {
        if (!ParseDate(date, out var first) || (until is not null && !ParseDate(until, out _)))
        {
            await RespondAsync("Pick a date from the list or type it as YYYY-MM-DD.", ephemeral: true);
            return;
        }
        if ((group is not null && !Guid.TryParse(group, out _)) || (group is null) == (people is null))
        {
            await RespondAsync("Pick a group from the list, or mention the people to invite. Use one of the two.", ephemeral: true);
            return;
        }
        var days = new List<DayOfWeek>();
        foreach (string name in Split(weekdays))
        {
            if (!Enum.TryParse<DayOfWeek>(name, true, out var day) || !Enum.IsDefined(day))
            {
                await RespondAsync("Enter weekday names separated by commas.", ephemeral: true);
                return;
            }
            days.Add(day);
        }

        await DeferAsync(ephemeral: true);
        var invitees = new HashSet<ulong>();
        foreach (string mention in Split(people))
        {
            if (!ulong.TryParse(mention.Trim('<', '@', '!', '>'), CultureInfo.InvariantCulture, out ulong userId) ||
                await ((IGuild)Context.Guild).GetUserAsync(userId, CacheMode.AllowDownload) is not { IsBot: false })
            {
                await ReplyAsync("Use Discord mentions or IDs for current human members of this server.");
                return;
            }
            invitees.Add(userId);
        }

        var requestId = new Guid((int)Context.Interaction.Id, (short)(Context.Interaction.Id >> 32),
            (short)(Context.Interaction.Id >> 48), 0, 0, 0, 0, 0, 0, 0, 1);
        var result = await sender.Send(new CreateEventCommand(Context.Guild.Id, Context.User.Id, requestId,
            group is null ? null : Guid.Parse(group), invitees.ToArray(), title, description, first, start, end, timezone,
            options.Value.TimeZoneId, repeat, days, ParseDate(until, out var last) ? last : null));
        await ReplyAsync(result.IsSuccess ? "Event saved. See its dates with /event show." : result.Error.Description);
    }

    [SlashCommand("respond", "Accept a series once; decline or withdraw from one date.")]
    public async Task RespondToEventAsync([Summary("event", "The event."), Autocomplete<EventAutocomplete>] string id,
        [Summary(description: "True if you are coming, false if not.")] bool attending,
        [Autocomplete<EventDateAutocomplete>, Summary(description: "The date. Leave it empty when only one is left.")] string? date = null)
    {
        if (await FindDateAsync(id, date, "respond") is not var (eventId, day))
            return;
        var result = await sender.Send(new RespondToEventCommand(Context.Guild.Id, Context.User.Id, eventId, day, attending));
        await ReplyAsync(result.IsFailure ? result.Error.Description : attending ? "Accepted." : "You are no longer attending.");
    }

    [SlashCommand("confirm", "Confirm an event date you organize, or every pending date of a series.")]
    public async Task ConfirmAsync([Summary("event", "The event."), Autocomplete<EventAutocomplete>] string id,
        [Autocomplete<EventDateAutocomplete>, Summary(description: "The date. Leave it empty when only one is left.")] string? date = null,
        [Summary("all-dates", "Confirm every upcoming date that is still pending.")] bool allDates = false)
    {
        if (allDates)
        {
            if (!Guid.TryParse(id, out var seriesId))
            {
                await RespondAsync(PickEvent, ephemeral: true);
                return;
            }
            await DeferAsync(ephemeral: true);
            var series = await sender.Send(new ConfirmEventSeriesCommand(Context.Guild.Id, Context.User.Id, seriesId));
            await ReplyAsync(series.IsFailure ? series.Error.Description
                : series.Value == 0 ? "Every upcoming date is already confirmed."
                : $"{series.Value} dates confirmed. Everyone who accepted gets one Discord message.");
            return;
        }
        if (await FindDateAsync(id, date, "confirm") is not var (eventId, day))
            return;
        var result = await sender.Send(new ConfirmEventCommand(Context.Guild.Id, Context.User.Id, eventId, day));
        await ReplyAsync(result.IsSuccess ? $"Confirmed with {result.Value.Accepted} attending." : result.Error.Description);
    }

    [SlashCommand("transfer", "Hand an event you organize over to another invited member.")]
    public async Task TransferAsync([Summary("event", "The event."), Autocomplete<EventAutocomplete>] string id,
        [Summary(description: "The new organizer; they must be invited to the event.")] IUser organizer)
    {
        if (!Guid.TryParse(id, out var eventId))
        {
            await RespondAsync(PickEvent, ephemeral: true);
            return;
        }
        await DeferAsync(ephemeral: true);
        var result = await sender.Send(new TransferEventCommand(Context.Guild.Id, Context.User.Id, eventId, organizer.Id));
        await ReplyAsync(result.IsSuccess ? $"{organizer.Mention} now organizes this event. You stay invited as going." : result.Error.Description);
    }

    [SlashCommand("cancel", "Cancel a date or explicitly cancel the entire series.")]
    public async Task CancelAsync([Summary("event", "The event."), Autocomplete<EventAutocomplete>] string id,
        [Autocomplete<EventDateAutocomplete>, Summary(description: "The date. Leave it empty when only one is left.")] string? date = null,
        [Summary("whole-series", "Cancel every date of a repeating event.")] bool wholeSeries = false)
    {
        // Without a date the command cancels everything, so that happens only when it was asked for.
        Guid eventId;
        DateOnly? day = null;
        if (wholeSeries)
        {
            if (!Guid.TryParse(id, out eventId) || date is not null)
            {
                await RespondAsync(date is null ? PickEvent : "Choose one: a date, or whole-series.", ephemeral: true);
                return;
            }
            await DeferAsync(ephemeral: true);
        }
        else if (await FindDateAsync(id, date, "cancel") is var (foundId, foundDay))
            (eventId, day) = (foundId, foundDay);
        else
            return;
        var result = await sender.Send(new CancelEventCommand(Context.Guild.Id, Context.User.Id, eventId, day));
        await ReplyAsync(result.IsSuccess ? $"Canceled {result.Value} date(s)." : result.Error.Description);
    }

    /// <summary>
    /// The picked event and date, after telling Discord to wait. An empty date means the only one the command still applies
    /// to; null when the member was told what to pick instead.
    /// </summary>
    private async Task<(Guid EventId, DateOnly Date)?> FindDateAsync(string id, string? date, string command)
    {
        if (!Guid.TryParse(id, out var eventId) || (date is not null && !ParseDate(date, out _)))
        {
            await RespondAsync(date is null ? PickEvent : "Pick the event and its date from the list.", ephemeral: true);
            return null;
        }
        await DeferAsync(ephemeral: true);
        if (ParseDate(date, out var day))
            return (eventId, day);
        var found = await sender.Send(new GetEventQuery(Context.Guild.Id, Context.User.Id, eventId));
        if (found.IsSuccess && EventSuggestions.Dates(found.Value.Details, command, clock.UtcNow) is [var only])
            return (eventId, only.Date);
        await ReplyAsync(found.IsFailure ? found.Error.Description : "Pick the date: this event has several, or none left for this.");
        return null;
    }

    private const string PickEvent = "Pick an event from the list.";
    private Task<IUserMessage> ReplyAsync(string message) => FollowupAsync(message, ephemeral: true, allowedMentions: AllowedMentions.None);
    private static bool ParseDate(string? date, out DateOnly value) =>
        DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out value);
    private static string[] Split(string? text) => (text ?? "").Split([' ', ','], StringSplitOptions.RemoveEmptyEntries);
}
