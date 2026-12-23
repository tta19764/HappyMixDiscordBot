using Discord;
using Discord.Interactions;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Events;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Bot.Interactions;

/// <summary>Which events and dates each /event command can work with.</summary>
internal static class EventSuggestions
{
    /// <summary>The date to show for an event: its next one that isn't canceled, or its last one.</summary>
    internal static EventOccurrence? Next(EventDetails details, DateTimeOffset now) =>
        details.Occurrences.Where(item => item.Status != OccurrenceStatus.Canceled && item.End > now).MinBy(item => item.Start)
            ?? details.Occurrences.MaxBy(item => item.Start);

    /// <summary>The dates the command still applies to, soonest first.</summary>
    internal static EventOccurrence[] Dates(EventDetails details, string command, DateTimeOffset now) => details.Occurrences
        .Where(item => command switch
        {
            "confirm" => item.Status == OccurrenceStatus.Pending && item.End > now,
            "cancel" => item.Status != OccurrenceStatus.Canceled && item.Start > now,
            _ => item.Status != OccurrenceStatus.Canceled && item.End > now
        }).OrderBy(item => item.Start).ToArray();

    /// <summary>Events the member can use the command on: their own to confirm, cancel or hand over, others' to answer.</summary>
    internal static IEnumerable<EventDetails> Events(MemberEvents events, string command, DateTimeOffset now) => events.Events.Where(details => command switch
    {
        "show" => true,
        "respond" => details.Event.CanceledAt is null && details.Invitees.Contains(events.ViewerId) && Dates(details, command, now).Length > 0,
        "transfer" => details.Event.CanceledAt is null && details.Event.OrganizerId == events.ViewerId,
        _ => details.Event.CanceledAt is null && details.Event.OrganizerId == events.ViewerId && Dates(details, command, now).Length > 0
    });

    internal static string Label(EventDetails details, DateTimeOffset now)
    {
        string when = Next(details, now) is { } next ? " · " + When(details, next) : "";
        int room = DateSuggestions.LabelLength - when.Length;
        string title = details.Event.Title;
        return (title.Length <= room ? title : title[..(room - 1)] + "…") + when;
    }

    /// <summary>The date in the event's own time zone.</summary>
    internal static string When(EventDetails details, EventOccurrence occurrence) => DateSuggestions.Range(occurrence.Start, occurrence.End,
        TimeZoneInfo.TryFindSystemTimeZoneById(details.Event.TimeZone, out var zone) ? zone : TimeZoneInfo.Utc);
}

public sealed class EventAutocomplete : AutocompleteHandler
{
    public override async Task<AutocompletionResult> GenerateSuggestionsAsync(IInteractionContext context,
        IAutocompleteInteraction autocompleteInteraction, IParameterInfo parameter, IServiceProvider services)
    {
        if (context.Guild is null || parameter.Command is not SlashCommandInfo command)
            return AutocompletionResult.FromSuccess();
        var now = services.GetRequiredService<IClock>().UtcNow;
        string typed = DateSuggestions.Typed(autocompleteInteraction);
        var events = (await services.GetRequiredService<ISender>().Send(new GetMemberEventsQuery(context.Guild.Id, context.User.Id))).Value;
        return DateSuggestions.Result(EventSuggestions.Events(events, command.Name, now)
            .Select(details => (Label: EventSuggestions.Label(details, now), Value: details.Event.Id.ToString()))
            .Where(item => item.Label.Contains(typed, StringComparison.CurrentCultureIgnoreCase)));
    }
}

/// <summary>The dates of the event picked in the same command.</summary>
public sealed class EventDateAutocomplete : AutocompleteHandler
{
    public override async Task<AutocompletionResult> GenerateSuggestionsAsync(IInteractionContext context,
        IAutocompleteInteraction autocompleteInteraction, IParameterInfo parameter, IServiceProvider services)
    {
        if (context.Guild is null || parameter.Command is not SlashCommandInfo command ||
            !Guid.TryParse(autocompleteInteraction.Data.Options.FirstOrDefault(option => option.Name == "event")?.Value as string, out var id))
            return AutocompletionResult.FromSuccess();
        var found = await services.GetRequiredService<ISender>().Send(new GetEventQuery(context.Guild.Id, context.User.Id, id));
        if (found.IsFailure)
            return AutocompletionResult.FromSuccess();
        var details = found.Value.Details;
        string typed = DateSuggestions.Typed(autocompleteInteraction);
        return DateSuggestions.Result(EventSuggestions.Dates(details, command.Name, services.GetRequiredService<IClock>().UtcNow)
            .Select(item => (Label: EventSuggestions.When(details, item), Value: DateSuggestions.Value(item.Date)))
            .Where(item => item.Label.Contains(typed, StringComparison.OrdinalIgnoreCase) || item.Value.StartsWith(typed, StringComparison.Ordinal)));
    }
}

/// <summary>Groups the member can plan an event for.</summary>
public sealed class EventGroupAutocomplete : AutocompleteHandler
{
    public override async Task<AutocompletionResult> GenerateSuggestionsAsync(IInteractionContext context,
        IAutocompleteInteraction autocompleteInteraction, IParameterInfo parameter, IServiceProvider services)
    {
        if (context.Guild is null)
            return AutocompletionResult.FromSuccess();
        string typed = DateSuggestions.Typed(autocompleteInteraction);
        var groups = (await services.GetRequiredService<ISender>().Send(new GetEventGroupsQuery(context.Guild.Id, context.User.Id))).Value;
        return DateSuggestions.Result(groups.Where(group => group.Name.Contains(typed, StringComparison.CurrentCultureIgnoreCase))
            .Select(group => (Label: group.Name, Value: group.Id.ToString())));
    }
}
