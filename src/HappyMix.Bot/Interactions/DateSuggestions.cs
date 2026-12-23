using System.Globalization;
using Discord;
using Discord.Interactions;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Guilds;
using HappyMix.Infrastructure.PandaScore;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Interactions;

/// <summary>Dates as people read them in suggestions. Discord shows suggestions as plain text, so times need a zone here.</summary>
internal static class DateSuggestions
{
    /// <summary>Discord shows at most this many suggestions, each up to <see cref="LabelLength"/> characters.</summary>
    internal const int Limit = 25;
    internal const int LabelLength = 100;

    internal static string Label(string text) => text.Length <= LabelLength ? text : text[..(LabelLength - 1)] + "…";

    internal static string Value(DateOnly date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    internal static string Day(DateOnly date) => date.ToString("ddd d MMM", CultureInfo.InvariantCulture);

    /// <summary>"Thu 24 Dec 18:30–22:00" in <paramref name="zone"/>.</summary>
    internal static string Range(DateTimeOffset start, DateTimeOffset end, TimeZoneInfo zone)
    {
        var (from, until) = (TimeZoneInfo.ConvertTime(start, zone), TimeZoneInfo.ConvertTime(end, zone));
        return $"{Day(DateOnly.FromDateTime(from.DateTime))} {from.ToString("HH:mm", CultureInfo.InvariantCulture)}–{until.ToString("HH:mm", CultureInfo.InvariantCulture)}";
    }

    /// <summary>Today and the days after it, "Thu 24 Dec · today", that match what was typed.</summary>
    internal static IEnumerable<(string Label, string Value)> NextDays(DateOnly today, int count, string typed) =>
        Enumerable.Range(0, count).Select(offset => (Date: today.AddDays(offset), Offset: offset))
            .Select(item => (Label: Day(item.Date) + (item.Offset switch { 0 => " · today", 1 => " · tomorrow", _ => "" }), Value: Value(item.Date)))
            .Where(item => item.Label.Contains(typed, StringComparison.OrdinalIgnoreCase) || item.Value.StartsWith(typed, StringComparison.Ordinal));

    /// <summary>The server's time zone, or the deployment's while the server hasn't chosen one.</summary>
    internal static async Task<TimeZoneInfo> ZoneAsync(IServiceProvider services, ulong guildId)
    {
        var saved = (await services.GetRequiredService<ISender>().Send(new GetGuildSettingsQuery(guildId))).Value;
        string id = saved?.TimeZoneId ?? services.GetRequiredService<IOptions<PandaScoreOptions>>().Value.TimeZoneId;
        return TimeZoneInfo.TryFindSystemTimeZoneById(id, out var zone) ? zone : TimeZoneInfo.Utc;
    }

    internal static string Typed(IAutocompleteInteraction interaction) => (interaction.Data.Current.Value as string)?.Trim() ?? "";

    internal static AutocompletionResult Result(IEnumerable<(string Label, string Value)> items) =>
        AutocompletionResult.FromSuccess(items.Take(Limit).Select(item => new AutocompleteResult(Label(item.Label), item.Value)));
}

/// <summary>The coming days. A group's hours are known for a week, so its command suggests seven.</summary>
public sealed class NextDaysAutocomplete : AutocompleteHandler
{
    public override async Task<AutocompletionResult> GenerateSuggestionsAsync(IInteractionContext context,
        IAutocompleteInteraction autocompleteInteraction, IParameterInfo parameter, IServiceProvider services)
    {
        if (context.Guild is null)
            return AutocompletionResult.FromSuccess();
        var zone = await DateSuggestions.ZoneAsync(services, context.Guild.Id);
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(services.GetRequiredService<IClock>().UtcNow, zone).DateTime);
        int days = parameter.Command.Module.SlashGroupName == "group" ? 7 : DateSuggestions.Limit;
        return DateSuggestions.Result(DateSuggestions.NextDays(today, days, DateSuggestions.Typed(autocompleteInteraction)));
    }
}

/// <summary>The member's upcoming one-off windows.</summary>
public sealed class AvailabilityWindowAutocomplete : AutocompleteHandler
{
    public override async Task<AutocompletionResult> GenerateSuggestionsAsync(IInteractionContext context,
        IAutocompleteInteraction autocompleteInteraction, IParameterInfo parameter, IServiceProvider services)
    {
        if (context.Guild is null)
            return AutocompletionResult.FromSuccess();
        var zone = await DateSuggestions.ZoneAsync(services, context.Guild.Id);
        var windows = (await services.GetRequiredService<ISender>().Send(new GetUpcomingAvailabilityQuery(context.Guild.Id, context.User.Id))).Value;
        string typed = DateSuggestions.Typed(autocompleteInteraction);
        return DateSuggestions.Result(windows.Select(window => (Label: Label(window, zone), Value: window.Id.ToString()))
            .Where(item => item.Label.Contains(typed, StringComparison.OrdinalIgnoreCase)));
    }

    internal static string Label(AvailabilityWindow window, TimeZoneInfo zone) =>
        DateSuggestions.Range(window.Start, window.End, zone) + (window.Tentative ? " · tentative" : "");
}
