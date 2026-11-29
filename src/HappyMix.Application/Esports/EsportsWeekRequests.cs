using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Domain.Abstractions;
using HappyMix.Domain.Esports;
using Microsoft.Extensions.Logging;

namespace HappyMix.Application.Esports;

/// <summary>
/// The followed teams' Dota 2 and CS2 matches of the server's current esports week. <see cref="Problem"/> says why the
/// schedule couldn't be read (the provider failed or no token is set); the list is empty then.
/// </summary>
public sealed record EsportsWeek(DateOnly Start, string TimeZone, IReadOnlyList<EsportsMatch> Matches, string? Problem = null)
{
    public DateOnly End => Start.AddDays(6);
    public IEnumerable<EsportsMatch> For(Esport game) => Matches.Where(match => match.Game == game);
}

public sealed record GetEsportsWeekQuery(ulong GuildId, string DefaultTimeZone) : IQuery<EsportsWeek>;

/// <summary>
/// Hourly: on the first day of each server's esports week, from 10:00 in its zone, posts the week's matches in each
/// game's esports channel where the weekly post is on. Each week is posted once. Returns how many posts went out.
/// </summary>
public sealed record PostEsportsWeeksCommand(IReadOnlyCollection<ulong> GuildIds, string DefaultTimeZone, string DefaultLanguage) : ICommand<int>;

/// <summary>Posts one game's week of matches in a channel. Best effort.</summary>
public interface IEsportsWeekPublisher
{
    Task PublishAsync(ulong guildId, ulong channelId, Esport game, EsportsWeek week, string language, CancellationToken cancellationToken);
}

public static class EsportsWeeks
{
    /// <summary>The hour (server time) the weekly post goes out on the first day of the week.</summary>
    public const int PostHour = 10;

    /// <summary>The first day of the week holding <paramref name="day"/>, for weeks starting on <paramref name="first"/>.</summary>
    public static DateOnly StartOf(DateOnly day, DayOfWeek first) => day.AddDays(-(((int)day.DayOfWeek - (int)first + 7) % 7));
}

internal sealed partial class EsportsWeekHandlers(IGuildSettingsStore settings, IGuildMatchFeed feed, IEnumerable<IEsportsWeekPublisher> publishers,
    IClock clock, ILogger<EsportsWeekHandlers> logger)
    : IQueryHandler<GetEsportsWeekQuery, EsportsWeek>, ICommandHandler<PostEsportsWeeksCommand, int>
{
    public async Task<Result<EsportsWeek>> Handle(GetEsportsWeekQuery query, CancellationToken cancellationToken)
    {
        var saved = await settings.GetAsync(query.GuildId, cancellationToken);
        return await WeekAsync(query.GuildId, saved, query.DefaultTimeZone, cancellationToken);
    }

    public async Task<Result<int>> Handle(PostEsportsWeeksCommand command, CancellationToken cancellationToken)
    {
        int posted = 0;
        foreach (ulong guildId in command.GuildIds)
        {
            var saved = await settings.GetAsync(guildId, cancellationToken);
            if (saved?.Preferences is not { WeeklyPost: true } preferences)
                continue;
            var zone = Zone(saved.TimeZoneId, command.DefaultTimeZone);
            var local = TimeZoneInfo.ConvertTime(clock.UtcNow, zone);
            var today = DateOnly.FromDateTime(local.DateTime);
            string weekKey = today.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
            if (today.DayOfWeek != preferences.WeekStart || local.Hour < EsportsWeeks.PostHour || preferences.WeeklyPostedFor == weekKey)
                continue;
            var week = await WeekAsync(guildId, saved, command.DefaultTimeZone, cancellationToken);
            if (week.Problem is not null)
                continue; // tried again next hour
            foreach (var game in new[] { Esport.Dota2, Esport.CounterStrike2 })
                if (preferences.ChannelFor(game) is { } channel && week.For(game).Any())
                    foreach (var publisher in publishers)
                    {
                        await publisher.PublishAsync(guildId, channel, game, week, CommunityDefaults.Normalize(game == Esport.CounterStrike2 ? preferences.CounterStrikeLanguage : preferences.Dota2Language) ?? command.DefaultLanguage, cancellationToken);
                        posted++;
                    }
            await settings.UpdateAsync(guildId, command.DefaultTimeZone, current => current with
            {
                Preferences = (current.Preferences ?? GuildEsportsPreferences.Default) with { WeeklyPostedFor = weekKey }
            }, cancellationToken);
        }
        return posted;
    }

    private async Task<EsportsWeek> WeekAsync(ulong guildId, GuildSettings? saved, string defaultZone, CancellationToken cancellationToken)
    {
        var preferences = saved?.Preferences ?? GuildEsportsPreferences.Default;
        var zone = Zone(saved?.TimeZoneId, defaultZone);
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.UtcNow, zone).DateTime);
        var start = EsportsWeeks.StartOf(today, preferences.WeekStart);
        try
        {
            return new EsportsWeek(start, zone.Id, await feed.GetWeekAsync(start, zone.Id, preferences, cancellationToken));
        }
        catch (Exception error) when (error is HttpRequestException or InvalidOperationException or TaskCanceledException
            && !cancellationToken.IsCancellationRequested)
        {
            LogWeekFailed(logger, guildId, error.Message);
            return new EsportsWeek(start, zone.Id, [], error.Message);
        }
    }

    private static TimeZoneInfo Zone(string? id, string fallback) =>
        id is not null && TimeZoneInfo.TryFindSystemTimeZoneById(id, out var zone) ? zone
        : TimeZoneInfo.TryFindSystemTimeZoneById(fallback, out var other) ? other : TimeZoneInfo.Utc;

    [LoggerMessage(Level = LogLevel.Warning, Message = "Esports week for server {GuildId} couldn't be loaded: {Reason}")]
    private static partial void LogWeekFailed(ILogger logger, ulong guildId, string reason);
}
