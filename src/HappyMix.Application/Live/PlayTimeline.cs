using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Players;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Live;

/// <summary>What a member's own "What I play" section shows.</summary>
/// <param name="SteamLinked">They have a verified Steam account (Steam can see their games).</param>
public sealed record MyPlaying(PlaySettings Settings, PlayingNow? Now, IReadOnlyList<GamePlayed> Week, IReadOnlyList<GamePlayed> AllTime, bool SteamLinked)
{
    /// <summary>Small game pictures by <see cref="GameArtwork.Key"/>.</summary>
    public IReadOnlyDictionary<string, string> Pictures { get; init; } = new Dictionary<string, string>();

    public string? Picture(string game) => Pictures.GetValueOrDefault(GameArtwork.Key(game));
}

public sealed record GetMyPlayingQuery(ulong UserId, DateOnly WeekStart) : IQuery<MyPlaying>;

/// <summary>Turns showing what one plays on or off, and each source.</summary>
public sealed record SetPlaySettingsCommand(ulong UserId, bool Share, bool UseSteam, bool UseDiscord) : ICommand<PlaySettings>;

/// <summary>"Don't count this": the game is never counted again and its time is deleted; or it's counted again.</summary>
public sealed record HidePlayedGameCommand(ulong UserId, string Game, bool Hide) : ICommand<PlaySettings>;

/// <summary>Closes games no source has confirmed for a while, at the last time one did. Returns how many closed.</summary>
public sealed record CloseStalePlayingCommand : ICommand<int>;

public static class PlayRules
{
    /// <summary>Steam is asked every two minutes and often drops a game for one answer, so a Steam-only game stays open this long.</summary>
    public static readonly TimeSpan SteamGrace = TimeSpan.FromMinutes(5);
    /// <summary>A game Discord saw is confirmed every few minutes; without that, it ends at the last time it was seen.</summary>
    public static readonly TimeSpan StaleAfter = TimeSpan.FromMinutes(20);
    /// <summary>Discord's own start time is trusted back this far.</summary>
    public static readonly TimeSpan MaxStartBack = TimeSpan.FromHours(24);

    /// <summary>Apps that show up as "Playing" but aren't games.</summary>
    private static readonly HashSet<string> NotGames = new(StringComparer.Ordinal)
    {
        "spotify", "visual studio code", "visual studio", "code", "obs", "obs studio", "streamlabs", "wallpaper engine", "steam", "discord",
        "youtube", "youtube music", "netflix", "twitch", "crunchyroll", "medal", "medal.tv", "outplayed", "overwolf", "google chrome", "chrome",
        "firefox", "microsoft edge", "photoshop", "adobe photoshop", "premiere pro", "after effects", "blender", "unity", "unreal editor",
        "jetbrains rider", "rider", "intellij idea", "pycharm", "webstorm", "notepad++", "figma", "aseprite", "soundpad", "voicemod",
        "nvidia broadcast", "nvidia geforce experience", "geforce experience", "steamvr", "wemod", "lossless scaling", "msi afterburner"
    };

    public static bool IsGame(string name) => !NotGames.Contains(GameKeys.Normalize(name));

    public static bool Hidden(PlaySettings settings, string game) =>
        settings.HiddenGames.Contains(GameKeys.Normalize(game), StringComparer.Ordinal);

    /// <summary>When the game being played now should end, if it ends at <paramref name="now"/>: at the last sighting once it went stale.</summary>
    public static DateTimeOffset End(PlayingNow playing, DateTimeOffset now) =>
        now - playing.Seen > (playing.Sources == PlaySources.Steam ? SteamGrace : StaleAfter) ? playing.Seen : now;
}

/// <summary>
/// One play line per member from two sources: Steam's game wins, Discord's status fills in when Steam shows nothing (a game
/// outside Steam, a private or unlinked Steam account, Steam offline). The same game from both is one stretch that starts
/// at the earliest sighting. Finished stretches are added to the member's game time.
/// </summary>
internal static class PlayTimeline
{
    public static async Task UpdateAsync(ILiveStore live, IPlayTimelineStore timeline, IEnumerable<ILeaderboardStore> totals, ulong userId,
        DateTimeOffset now, CancellationToken cancellationToken)
    {
        var steam = await live.GetOpenAsync(userId, "steam");
        var discord = await live.GetOpenAsync(userId, "discord");
        string? game = steam?.Game ?? discord?.Game;
        var current = await timeline.GetNowAsync(userId);
        if (game is null)
        {
            // Steam alone often drops a game for one answer: keep it until the grace is over (closed by CloseStalePlayingCommand).
            if (current is not null && (current.Sources != PlaySources.Steam || now - current.Seen > PlayRules.SteamGrace))
                await CloseAsync(timeline, totals, current, PlayRules.End(current, now), cancellationToken);
            return;
        }

        var sources = PlaySources.None;
        var start = now;
        foreach (var (session, source) in new[] { (steam, PlaySources.Steam), (discord, PlaySources.Discord) })
            if (session is not null && GameKeys.Normalize(session.Game) == GameKeys.Normalize(game))
            {
                sources |= source;
                if (session.StartedAt < start)
                    start = session.StartedAt;
            }

        if (current is not null && GameKeys.Normalize(current.Game) == GameKeys.Normalize(game))
        {
            await timeline.SaveNowAsync(current with
            {
                Sources = current.Sources | sources,
                Seen = now,
                Started = start < current.Started && sources.HasFlag(PlaySources.Discord) ? start : current.Started
            });
            return;
        }
        if (current is not null)
        {
            var end = PlayRules.End(current, now);
            await CloseAsync(timeline, totals, current, end, cancellationToken);
            if (start < end)
                start = end; // never overlap the game before
        }
        await timeline.SaveNowAsync(new PlayingNow(userId, game, sources, start, now));
    }

    /// <summary>Ends the member's current game at <paramref name="end"/> and counts it.</summary>
    public static async Task CloseAsync(IPlayTimelineStore timeline, IEnumerable<ILeaderboardStore> totals, PlayingNow current, DateTimeOffset end,
        CancellationToken cancellationToken)
    {
        await timeline.RemoveNowAsync(current.UserId);
        if (end > current.Started)
            foreach (var store in totals)
                await store.AddGameTimeAsync(current.UserId, current.Game, current.Started, end, (int)current.Sources, cancellationToken);
    }
}

internal sealed class PlayHandlers(ILiveStore live, IPlayTimelineStore timeline, IEnumerable<ILeaderboardStore> totals, IPlayerGameStore players, IClock clock,
    IEnumerable<GameArtwork> artwork)
    : IQueryHandler<GetMyPlayingQuery, MyPlaying>, ICommandHandler<SetPlaySettingsCommand, PlaySettings>,
      ICommandHandler<HidePlayedGameCommand, PlaySettings>, ICommandHandler<CloseStalePlayingCommand, int>
{
    public async Task<Result<MyPlaying>> Handle(GetMyPlayingQuery query, CancellationToken cancellationToken)
    {
        var settings = await timeline.GetSettingsAsync(query.UserId);
        var store = totals.FirstOrDefault();
        var week = store is null ? [] : await store.PlayedAsync(query.UserId, query.WeekStart, cancellationToken);
        var all = store is null ? [] : await store.PlayedAsync(query.UserId, null, cancellationToken);
        bool steam = (await players.ListSteamAsync(query.UserId)).Any(account => account.Verified);
        var now = await timeline.GetNowAsync(query.UserId);
        var pictures = artwork.FirstOrDefault() is { } art
            ? await art.PicturesAsync(week.Take(8).Concat(all.Take(8)).Select(game => game.Game).Concat(now is null ? [] : [now.Game]), cancellationToken)
            : new Dictionary<string, string>();
        return Result.Success(new MyPlaying(settings, now, week, all, steam) { Pictures = pictures });
    }

    public async Task<Result<PlaySettings>> Handle(SetPlaySettingsCommand command, CancellationToken cancellationToken)
    {
        var settings = await timeline.GetSettingsAsync(command.UserId) with
        {
            Share = command.Share, UseSteam = command.UseSteam, UseDiscord = command.UseDiscord
        };
        await timeline.SaveSettingsAsync(settings);
        // A source turned off (or sharing as a whole) stops at once.
        foreach (string source in new[] { "steam", "discord" })
            if ((!settings.Share || !settings.Uses(source)) && await live.GetOpenAsync(command.UserId, source) is { } open)
                await live.EndAsync(open.Id, clock.UtcNow);
        if (await timeline.GetNowAsync(command.UserId) is { } current
            && (!settings.Share || (await live.GetOpenAsync(command.UserId, "steam") is null && await live.GetOpenAsync(command.UserId, "discord") is null)))
            await PlayTimeline.CloseAsync(timeline, totals, current, PlayRules.End(current, clock.UtcNow), cancellationToken);
        else
            await PlayTimeline.UpdateAsync(live, timeline, totals, command.UserId, clock.UtcNow, cancellationToken);
        return Result.Success(settings);
    }

    public async Task<Result<PlaySettings>> Handle(HidePlayedGameCommand command, CancellationToken cancellationToken)
    {
        string key = GameKeys.Normalize(command.Game);
        var settings = await timeline.GetSettingsAsync(command.UserId);
        var hidden = settings.HiddenGames.Where(game => game != key).ToList();
        if (command.Hide)
        {
            hidden.Add(key);
            foreach (var store in totals)
                await store.ForgetGameAsync(command.UserId, command.Game, cancellationToken);
            if (await timeline.GetNowAsync(command.UserId) is { } current && GameKeys.Normalize(current.Game) == key)
                await timeline.RemoveNowAsync(command.UserId);
            foreach (string source in new[] { "steam", "discord" })
                if (await live.GetOpenAsync(command.UserId, source) is { } open && GameKeys.Normalize(open.Game) == key)
                    await live.EndAsync(open.Id, clock.UtcNow);
        }
        settings = settings with { Hidden = hidden.Take(200).ToArray() };
        await timeline.SaveSettingsAsync(settings);
        return Result.Success(settings);
    }

    public async Task<Result<int>> Handle(CloseStalePlayingCommand command, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        int closed = 0;
        foreach (var playing in await timeline.ListNowAsync())
        {
            if (PlayRules.End(playing, now) == now)
                continue;
            await PlayTimeline.CloseAsync(timeline, totals, playing, playing.Seen, cancellationToken);
            // The sources' own stretches end too, so they don't come back on the next answer.
            foreach (string source in new[] { "steam", "discord" })
                if (await live.GetOpenAsync(playing.UserId, source) is { } open)
                    await live.EndAsync(open.Id, playing.Seen);
            closed++;
        }
        return Result.Success(closed);
    }
}
