using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.News;
using HappyMix.Application.News;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;

namespace HappyMix.Api.Controllers;

public enum NewsKind { PatchNotes, Announcements, Press }

/// <param name="Channel">The name of its Discord channel; null when that is gone or hidden from the person.</param>
/// <param name="Deleting">It is being deleted: Discord refused before, so deleting again finishes it.</param>
/// <param name="CanManage">Whether the person may change or delete it.</param>
public sealed record NewsGame(uint AppId, string Name, ulong OwnerId, ulong ChannelId, string? Channel, IReadOnlyList<NewsKind> Kinds, bool Follows,
    IReadOnlyList<ulong> Followers, DateTimeOffset Since, bool Deleting, bool CanManage);

/// <param name="Source">The site of a press article; null for the developer's own posts.</param>
public sealed record NewsPost(string Id, uint AppId, string Game, NewsKind Kind, string Title, string Url, string? Source, DateTimeOffset At);

/// <param name="Silent">Games Steam didn't answer about.</param>
public sealed record NewsFeed(IReadOnlyList<NewsPost> Posts, IReadOnlyList<string> Silent);

/// <param name="AppId">The game's number on Steam.</param>
public sealed record NewsInput([Range(1, uint.MaxValue)] uint AppId, [Required, MaxLength(65)] string Name, [Required] IReadOnlyList<NewsKind> Kinds);

public sealed record NewsKindsInput([Required] IReadOnlyList<NewsKind> Kinds);

public sealed record NewsFollowInput(bool Follows);

/// <summary>News of Steam games: what each game's Discord channel gets, who follows it, and the latest posts.</summary>
[Route("api/v1/servers/{guildId}/news")]
[ServerMember]
public sealed class NewsController(ISender sender, IDashboardDiscord discord, IGameNewsGateway steam, IMemoryCache memory, TimeProvider clock) : ApiController
{
    private const int PostsPerGame = 12, FeedDays = 45;
    private static readonly TimeSpan Fresh = TimeSpan.FromMinutes(10), AfterFailure = TimeSpan.FromMinutes(1);

    [HttpGet("", Name = "getNews")]
    public async Task<ActionResult<IReadOnlyList<NewsGame>>> List(ulong guildId, CancellationToken cancellationToken)
    {
        var games = (await sender.Send(new GetGameNewsQuery(guildId), cancellationToken)).Value;
        if (games.Length == 0)
            return Array.Empty<NewsGame>();
        var followers = await discord.RoleHoldersAsync(guildId, games.Select(game => Id(game.RoleId)).ToArray(), cancellationToken);
        var channels = (await discord.ChannelsAsync(guildId, UserId, cancellationToken)).ToDictionary(channel => channel.Id, channel => channel.Name);
        return games.Select(game =>
        {
            var holders = followers.GetValueOrDefault(Id(game.RoleId)) ?? [];
            return new NewsGame(game.AppId, game.Name, Id(game.OwnerId), Id(game.ChannelId), channels.GetValueOrDefault(Id(game.ChannelId)), Kinds(game.Sources), holders.Contains(UserId),
                holders, DateTimeOffset.FromUnixTimeSeconds(game.CreatedAt), game.Deleting, Member.Administrator || Id(game.OwnerId) == UserId);
        }).ToArray();
    }

    /// <summary>The latest posts of every game on the list, the newest first: only the kinds its channel gets.</summary>
    [HttpGet("posts", Name = "getNewsPosts")]
    public async Task<ActionResult<NewsFeed>> Posts(ulong guildId, CancellationToken cancellationToken)
    {
        var games = (await sender.Send(new GetGameNewsQuery(guildId), cancellationToken)).Value.Where(game => !game.Deleting).ToArray();
        var read = await Task.WhenAll(games.Select(async game => (Game: game, Posts: await LatestAsync(game.AppId, cancellationToken))));
        return new NewsFeed(read.SelectMany(item => (item.Posts ?? []).Where(post => (post.Kind & item.Game.Sources) != 0 && post.Title.Length > 0
                && Uri.TryCreate(post.Url, UriKind.Absolute, out var address) && address.Scheme == Uri.UriSchemeHttps)
                .OrderByDescending(post => post.At).Take(PostsPerGame)
                .Select(post => new NewsPost(post.Id, item.Game.AppId, item.Game.Name, Kinds(post.Kind)[0], post.Title, post.Url, post.Kind == GameNewsSources.Press ? post.Site : null, post.At)))
                .OrderByDescending(post => post.At).ToArray(),
            read.Where(item => item.Posts is null).Select(item => item.Game.Name).ToArray());
    }

    /// <summary>Starts posting a game's news: makes its Discord channel and role, and gives the role to whoever asked.</summary>
    [HttpPost("", Name = "addNews")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Add(ulong guildId, NewsInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new CreateGameNewsCommand(guildId, UserId, input.AppId, input.Name, Sources(input.Kinds)), cancellationToken));

    /// <summary>Takes or gives back the role that is pinged.</summary>
    [HttpPut("{appId}/follow", Name = "followNews")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Follow(ulong guildId, uint appId, NewsFollowInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SubscribeGameNewsCommand(guildId, UserId, appId, input.Follows), cancellationToken));

    /// <summary>Chooses what the channel gets; for whoever added the game and administrators.</summary>
    [HttpPut("{appId}/kinds", Name = "setNewsKinds")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Change(ulong guildId, uint appId, NewsKindsInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetGameNewsSourcesCommand(guildId, UserId, Member.Administrator, appId, Sources(input.Kinds)), cancellationToken));

    /// <summary>Deletes the game's channel and role; for whoever added the game and administrators.</summary>
    [HttpDelete("{appId}", Name = "deleteNews")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Delete(ulong guildId, uint appId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new DeleteGameNewsCommand(guildId, UserId, Member.Administrator, appId), cancellationToken));

    /// <summary>Null when Steam doesn't answer; the answer is shared by everyone for a few minutes.</summary>
    private async Task<IReadOnlyList<GameNewsPost>?> LatestAsync(uint appId, CancellationToken cancellationToken)
    {
        string key = $"news-posts:{appId}";
        if (memory.TryGetValue(key, out IReadOnlyList<GameNewsPost>? kept))
            return kept;
        IReadOnlyList<GameNewsPost>? posts = null;
        try
        {
            posts = await steam.ReadPostsAsync(appId, clock.GetUtcNow().AddDays(-FeedDays).ToUnixTimeSeconds(), cancellationToken);
        }
        catch (GameNewsException) when (!cancellationToken.IsCancellationRequested)
        {
        }
        cancellationToken.ThrowIfCancellationRequested();
        return memory.Set(key, posts, posts is null ? AfterFailure : Fresh);
    }

    private ActionResult Done(Result<GameNewsSubscription> result) => result.IsSuccess ? NoContent() : Refused(result.Error);

    private static ulong Id(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);

    private static NewsKind[] Kinds(GameNewsSources sources) => Enum.GetValues<NewsKind>().Where(kind => (sources & Source(kind)) != 0).ToArray();

    private static GameNewsSources Sources(IEnumerable<NewsKind> kinds) => kinds.Aggregate(GameNewsSources.None, (all, kind) => all | Source(kind));

    private static GameNewsSources Source(NewsKind kind) => kind switch
    {
        NewsKind.PatchNotes => GameNewsSources.PatchNotes,
        NewsKind.Press => GameNewsSources.Press,
        _ => GameNewsSources.Announcements
    };
}
