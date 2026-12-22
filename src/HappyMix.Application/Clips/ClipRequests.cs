using HappyMix.Application.Abstractions.Guilds;
using System.Globalization;
using System.Text.RegularExpressions;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Clips;

/// <summary>An Outplayed link: https://outplayed.tv/{game}/{id}.</summary>
public sealed record OutplayedLink(string Game, string ClipId, string Url);

public static partial class OutplayedLinks
{
    [GeneratedRegex(@"https?://(?:www\.)?outplayed\.tv/(?<game>[a-z0-9][a-z0-9_-]{0,48})/(?<id>[A-Za-z0-9_-]{3,40})(?![A-Za-z0-9_-])", RegexOptions.IgnoreCase)]
    private static partial Regex Link();

    [GeneratedRegex(@"#(?<tag>[\p{L}\p{N}_]{2,60})")]
    private static partial Regex Hashtag();

    /// <summary>Every Outplayed clip link in the text, once each.</summary>
    public static IReadOnlyList<OutplayedLink> Find(string? text) =>
        string.IsNullOrEmpty(text) ? [] : Link().Matches(text)
            .Select(match => new OutplayedLink(match.Groups["game"].Value.ToLowerInvariant(), match.Groups["id"].Value,
                $"https://outplayed.tv/{match.Groups["game"].Value.ToLowerInvariant()}/{match.Groups["id"].Value}"))
            .DistinctBy(link => link.ClipId)
            .ToArray();

    /// <summary>
    /// The game's name: the message's hashtag for it when there is one (#Phasmophobia), else the link's part with each
    /// word capitalized (counter-strike-2 → Counter Strike 2).
    /// </summary>
    public static string GameName(string game, string? text)
    {
        string key = Letters(game);
        if (text is not null)
            foreach (Match tag in Hashtag().Matches(text))
                if (Letters(tag.Groups["tag"].Value) == key)
                    return tag.Groups["tag"].Value;
        return string.Join(' ', game.Split(['-', '_'], StringSplitOptions.RemoveEmptyEntries)
            .Select(word => char.ToUpper(word[0], CultureInfo.InvariantCulture) + word[1..]));
    }

    private static string Letters(string value) => new(value.Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant).ToArray());
}

/// <summary>Saves the Outplayed clips of one Discord message. Returns how many were new.</summary>
/// <param name="ViewChannelId">The channel whose members may see the clips (a public thread's parent).</param>
public sealed record SaveOutplayedClipsCommand(ulong GuildId, ulong ChannelId, ulong ViewChannelId, ulong MessageId, ulong AuthorId,
    DateTimeOffset PostedAt, string Text) : ICommand<int>;

/// <summary>Removes the clips of a deleted Discord message. Returns how many.</summary>
public sealed record RemoveMessageClipsCommand(ulong GuildId, ulong MessageId) : ICommand<int>;

/// <summary>Marks or unmarks a clip as the person's favourite, or the server's when <paramref name="Server"/> is set.</summary>
public sealed record SetClipFavoriteCommand(ulong GuildId, string ClipId, ulong UserId, bool Server, bool Favorite) : ICommand<bool>;

/// <summary>An administrator takes a clip out of the library. Returns the removed clip, so its Discord message can go too.</summary>
public sealed record RemoveClipCommand(ulong GuildId, string ClipId) : ICommand<OutplayedClip?>;

/// <summary>
/// Checks up to <paramref name="Take"/> clips not checked for about a day on Outplayed, waiting <paramref name="Pause"/>
/// between pages. Clips missing several times in a row (the server's choice) are hidden from the library until they are found again.
/// </summary>
public sealed record CheckClipsCommand(int Take, TimeSpan Pause = default) : ICommand<ClipCheckRun>;

/// <summary>How many clips a check run read, how many were missing, and whether it looked like an Outplayed outage (nothing hidden).</summary>
public sealed record ClipCheckRun(int Checked, int Missing, bool Outage);

public static class ClipChecks
{
    /// <summary>A clip is checked again this long after its last check: about once a day.</summary>
    public static readonly TimeSpan CheckEvery = TimeSpan.FromHours(23);

    /// <summary>How many clips one run of the job checks.</summary>
    public const int PerRun = 100;

    /// <summary>
    /// When nearly every clip of a run looks gone, Outplayed is more likely down or changed than the clips deleted: at
    /// least 5 checks with 80 % or more missing count as an outage.
    /// </summary>
    public static bool LooksLikeOutage(int checkedCount, int missing) => checkedCount >= 5 && missing * 5 >= checkedCount * 4;
}

/// <summary>A clip the viewer may see, or null.</summary>
public sealed record GetClipQuery(ulong GuildId, string ClipId, IReadOnlyCollection<ulong>? Channels) : IQuery<OutplayedClip?>;

/// <summary>The server's clip library: one view and its filters, one page of one game or all.</summary>
public sealed record GetClipLibraryQuery(ulong GuildId, ClipFilter Filter, string? Game, int Page) : IQuery<ClipLibrary>;

/// <param name="Game">The chosen game, or null for all games.</param>
/// <param name="Authors">Who posted clips in this view, for the sender filter.</param>
/// <param name="MineCount">How many clips the viewer posted, so My clips shows only for those who have any.</param>
public sealed record ClipLibrary(ClipView View, IReadOnlyList<ClipGame> Games, string? Game, IReadOnlyList<ClipEntry> Clips, int Total, int Page,
    int PageCount, int MineCount, IReadOnlyList<ClipAuthor> Authors)
{
    public const int PageSize = 24;
}

internal sealed class ClipHandlers(IClipStore store, IOutplayedMedia media, IGameArtLookup art, IClock clock, IServerRulesStore? rules = null) :
    ICommandHandler<SaveOutplayedClipsCommand, int>, ICommandHandler<RemoveMessageClipsCommand, int>,
    ICommandHandler<SetClipFavoriteCommand, bool>, ICommandHandler<RemoveClipCommand, OutplayedClip?>, ICommandHandler<CheckClipsCommand, ClipCheckRun>,
    IQueryHandler<GetClipQuery, OutplayedClip?>, IQueryHandler<GetClipLibraryQuery, ClipLibrary>
{
    public async Task<Result<int>> Handle(SaveOutplayedClipsCommand command, CancellationToken cancellationToken)
    {
        int added = 0;
        foreach (var link in OutplayedLinks.Find(command.Text))
        {
            if (await store.ExistsAsync(command.GuildId, link.ClipId, cancellationToken))
                continue;
            // Without the page's video the clip is still kept, with links to Outplayed and the message.
            var found = await media.GetAsync(link.Url, cancellationToken);
            string name = OutplayedLinks.GameName(link.Game, command.Text);
            if (!await store.AddAsync(new OutplayedClip(command.GuildId, link.ClipId, link.Game, name, link.Url, command.ChannelId, command.ViewChannelId,
                    command.MessageId, command.AuthorId, command.PostedAt, found?.VideoUrl, found?.ImageUrl, found?.LengthSeconds), cancellationToken))
                continue;
            added++;
            // The game's picture is looked up once, with the first clip of the game.
            if (!await store.HasGameArtAsync(link.Game, cancellationToken) && await art.FindAsync(name, cancellationToken) is (true, var picture))
                await store.SetGameArtAsync(link.Game, picture, clock.UtcNow, cancellationToken);
        }
        return added;
    }

    public async Task<Result<int>> Handle(RemoveMessageClipsCommand command, CancellationToken cancellationToken) =>
        await store.RemoveMessageAsync(command.GuildId, command.MessageId, cancellationToken);

    public async Task<Result<bool>> Handle(SetClipFavoriteCommand command, CancellationToken cancellationToken)
    {
        if (await store.GetAsync(command.GuildId, command.ClipId, cancellationToken) is null)
            return false;
        await store.SetFavoriteAsync(command.GuildId, command.ClipId, command.Server ? 0 : command.UserId, command.Favorite, cancellationToken);
        return true;
    }

    public async Task<Result<OutplayedClip?>> Handle(RemoveClipCommand command, CancellationToken cancellationToken)
    {
        var clip = await store.GetAsync(command.GuildId, command.ClipId, cancellationToken);
        if (clip is not null)
            await store.RemoveAsync(command.GuildId, command.ClipId, cancellationToken);
        // A plain null would count as a failure.
        return Result.Success<OutplayedClip?>(clip);
    }

    public async Task<Result<ClipCheckRun>> Handle(CheckClipsCommand command, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var due = await store.DueForCheckAsync(now - ClipChecks.CheckEvery, command.Take, cancellationToken);
        // The same link posted in several servers is read once.
        var checks = new Dictionary<string, ClipCheck>(StringComparer.Ordinal);
        var results = new List<(OutplayedClip Clip, ClipCheck Check)>(due.Count);
        foreach (var clip in due)
        {
            if (!checks.TryGetValue(clip.Url, out var check))
            {
                if (checks.Count > 0 && command.Pause > TimeSpan.Zero)
                    await Task.Delay(command.Pause, cancellationToken);
                check = checks[clip.Url] = await media.CheckAsync(clip.Url, clip.LengthSeconds is null, cancellationToken);
            }
            results.Add((clip, check));
        }
        int missing = results.Count(result => result.Check.Reach == ClipReach.Missing);
        bool outage = ClipChecks.LooksLikeOutage(results.Count, missing);
        var hideAfter = new Dictionary<ulong, int>();
        foreach (ulong guild in results.Select(result => result.Clip.GuildId).Distinct())
            hideAfter[guild] = (rules is null ? new ServerRules(guild) : await rules.GetAsync(guild, cancellationToken)).ClipMisses;
        foreach (var (clip, check) in results)
            await store.RecordCheckAsync(clip.GuildId, clip.ClipId, outage && check.Reach == ClipReach.Missing ? new ClipCheck(ClipReach.Unknown) : check,
                now, hideAfter[clip.GuildId], cancellationToken);
        return new ClipCheckRun(results.Count, missing, outage);
    }

    public async Task<Result<OutplayedClip?>> Handle(GetClipQuery query, CancellationToken cancellationToken) =>
        Result.Success(await store.GetAsync(query.GuildId, query.ClipId, cancellationToken) is { } clip
            && (query.Channels is null || query.Channels.Contains(clip.ViewChannelId)) ? clip : null);

    public async Task<Result<ClipLibrary>> Handle(GetClipLibraryQuery query, CancellationToken cancellationToken)
    {
        var filter = query.Filter;
        var games = await store.GamesAsync(query.GuildId, filter, cancellationToken);
        var authors = await store.AuthorsAsync(query.GuildId, filter, cancellationToken);
        int mine = (await store.GamesAsync(query.GuildId, new ClipFilter(filter.ViewerId, ClipView.Mine, filter.Channels), cancellationToken))
            .Sum(game => game.Count);
        string? game = games.FirstOrDefault(item => item.Game == query.Game)?.Game;
        int total = game is null ? games.Sum(item => item.Count) : games.First(item => item.Game == game).Count;
        int pages = Math.Max(1, (total + ClipLibrary.PageSize - 1) / ClipLibrary.PageSize);
        int page = Math.Clamp(query.Page, 1, pages);
        var (clips, _) = await store.ListAsync(query.GuildId, filter, game, (page - 1) * ClipLibrary.PageSize, ClipLibrary.PageSize, cancellationToken);
        return new ClipLibrary(filter.View, games, game, clips, total, page, pages, mine, authors);
    }
}
