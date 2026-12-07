using System.Globalization;
using System.Text.RegularExpressions;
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
public sealed record SaveOutplayedClipsCommand(ulong GuildId, ulong ChannelId, ulong MessageId, ulong AuthorId, DateTimeOffset PostedAt, string Text)
    : ICommand<int>;

/// <summary>Removes the clips of a deleted Discord message. Returns how many.</summary>
public sealed record RemoveMessageClipsCommand(ulong GuildId, ulong MessageId) : ICommand<int>;

/// <summary>The server's clip library, one page of one game or all.</summary>
public sealed record GetClipLibraryQuery(ulong GuildId, string? Game, int Page) : IQuery<ClipLibrary>;

/// <param name="Game">The chosen game, or null for all games.</param>
public sealed record ClipLibrary(IReadOnlyList<ClipGame> Games, string? Game, IReadOnlyList<OutplayedClip> Clips, int Total, int Page, int PageCount)
{
    public const int PageSize = 24;
}

internal sealed class ClipHandlers(IClipStore store, IOutplayedMedia media) :
    ICommandHandler<SaveOutplayedClipsCommand, int>, ICommandHandler<RemoveMessageClipsCommand, int>, IQueryHandler<GetClipLibraryQuery, ClipLibrary>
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
            if (await store.AddAsync(new OutplayedClip(command.GuildId, link.ClipId, link.Game, OutplayedLinks.GameName(link.Game, command.Text), link.Url,
                    command.ChannelId, command.MessageId, command.AuthorId, command.PostedAt, found?.VideoUrl, found?.ImageUrl), cancellationToken))
                added++;
        }
        return added;
    }

    public async Task<Result<int>> Handle(RemoveMessageClipsCommand command, CancellationToken cancellationToken) =>
        await store.RemoveMessageAsync(command.GuildId, command.MessageId, cancellationToken);

    public async Task<Result<ClipLibrary>> Handle(GetClipLibraryQuery query, CancellationToken cancellationToken)
    {
        var games = await store.GamesAsync(query.GuildId, cancellationToken);
        string? game = games.FirstOrDefault(item => item.Game == query.Game)?.Game;
        int total = game is null ? games.Sum(item => item.Count) : games.First(item => item.Game == game).Count;
        int pages = Math.Max(1, (total + ClipLibrary.PageSize - 1) / ClipLibrary.PageSize);
        int page = Math.Clamp(query.Page, 1, pages);
        var (clips, _) = await store.ListAsync(query.GuildId, game, (page - 1) * ClipLibrary.PageSize, ClipLibrary.PageSize, cancellationToken);
        return new ClipLibrary(games, game, clips, total, page, pages);
    }
}
