using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Clips;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>The filters of the clip pages: who posted, the posting days (server time) and the order.</summary>
public sealed record ClipFilters(ulong? Author, DateOnly? From, DateOnly? To, bool Oldest)
{
    public bool Any => Author is not null || From is not null || To is not null || Oldest;

    /// <summary>The filters from the address; unknown values are ignored, and a range given backwards is turned around.</summary>
    public static ClipFilters Read(string? sender, string? from, string? to, string? sort)
    {
        static DateOnly? Day(string? value) =>
            DateOnly.TryParseExact(value, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var day)
                ? day : null;
        ulong? author = ulong.TryParse(sender, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out ulong id) ? id : null;
        DateOnly? start = Day(from), end = Day(to);
        if (start is { } a && end is { } b && a > b)
            (start, end) = (end, start);
        return new(author, start, end, sort == "oldest");
    }

    /// <summary>The address part of the filters, empty when none is set.</summary>
    public IEnumerable<string> Query()
    {
        if (Author is { } author)
            yield return "sender=" + author.ToString(System.Globalization.CultureInfo.InvariantCulture);
        if (From is { } from)
            yield return "from=" + from.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        if (To is { } to)
            yield return "to=" + to.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        if (Oldest)
            yield return "sort=oldest";
    }
}

/// <summary>The server's Outplayed clip library: all clips, the server's favourites, the viewer's own clips or favourites.</summary>
/// <param name="Channels">Text channels where the viewer and the bot may post a clip.</param>
public sealed record ClipsPage(ulong GuildId, string GuildName, bool IsAdmin, ClipLibrary Library, ClipFilters Filters, TimeZoneInfo Zone, MemberNames Names,
    bool Scanning, BannerModel? Banner, IReadOnlyList<ClipChannel> Channels)
{
    /// <summary>Each view's address part and label.</summary>
    public static readonly (ClipView View, string Path, string Label, string Icon)[] Views =
    [
        (ClipView.All, "", "Clips_All", "films"),
        (ClipView.Favorites, "favorites", "Clips_Favorites", "trophy"),
        (ClipView.Mine, "mine", "Clips_Mine", "user"),
        (ClipView.MyFavorites, "mine/favorites", "Clips_MyFavorites", "sparkle")
    ];

    /// <summary>A clip page's address, keeping the filters unless <paramref name="filters"/> is false.</summary>
    public string Url(ClipView view, string? game = null, int page = 1, bool filters = true)
    {
        var query = new List<string>();
        if (game is not null)
            query.Add("game=" + Uri.EscapeDataString(game));
        if (filters)
            query.AddRange(Filters.Query());
        if (page > 1)
            query.Add("page=" + page.ToString(System.Globalization.CultureInfo.InvariantCulture));
        return Path(view) + (query.Count > 0 ? "?" + string.Join('&', query) : "");
    }

    public string Path(ClipView view)
    {
        string part = Views.First(item => item.View == view).Path;
        return $"/clips/{GuildId}" + (part.Length > 0 ? "/" + part : "");
    }

    /// <summary>This page's address, for coming back after a button.</summary>
    public string Here => Url(Library.View, Library.Game, Library.Page);
}

public sealed partial class DashboardController
{
    [HttpGet("/clips/{guildId}")]
    public Task<IActionResult> Clips(ulong guildId, string? game, [FromQuery(Name = "sender")] string? by, string? from, string? to, string? sort,
        [FromServices] OutplayedClipWatcher watcher, int page = 1) =>
        ClipsAsync(guildId, ClipView.All, game, ClipFilters.Read(by, from, to, sort), page, watcher);

    [HttpGet("/clips/{guildId}/favorites")]
    public Task<IActionResult> ClipFavorites(ulong guildId, string? game, [FromQuery(Name = "sender")] string? by, string? from, string? to, string? sort,
        [FromServices] OutplayedClipWatcher watcher, int page = 1) =>
        ClipsAsync(guildId, ClipView.Favorites, game, ClipFilters.Read(by, from, to, sort), page, watcher);

    [HttpGet("/clips/{guildId}/mine")]
    public Task<IActionResult> MyClips(ulong guildId, string? game, string? from, string? to, string? sort,
        [FromServices] OutplayedClipWatcher watcher, int page = 1) =>
        ClipsAsync(guildId, ClipView.Mine, game, ClipFilters.Read(null, from, to, sort), page, watcher);

    [HttpGet("/clips/{guildId}/mine/favorites")]
    public Task<IActionResult> MyClipFavorites(ulong guildId, string? game, [FromQuery(Name = "sender")] string? by, string? from, string? to, string? sort,
        [FromServices] OutplayedClipWatcher watcher, int page = 1) =>
        ClipsAsync(guildId, ClipView.MyFavorites, game, ClipFilters.Read(by, from, to, sort), page, watcher);

    private async Task<IActionResult> ClipsAsync(ulong guildId, ClipView view, string? game, ClipFilters filters, int page, OutplayedClipWatcher watcher)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        var zone = await GetGuildZoneAsync(guildId, cancel);
        // The day range is in server time: from the start of the first day to the end of the last.
        DateTimeOffset? Start(DateOnly? day) => day is { } value
            ? new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(value.ToDateTime(TimeOnly.MinValue), DateTimeKind.Unspecified), zone), TimeSpan.Zero)
            : null;
        var filter = new ClipFilter(member.Id, view, ClipChannels(guildId, member, watcher), filters.Author, Start(filters.From),
            Start(filters.To?.AddDays(1)), filters.Oldest);
        var library = (await sender.Send(new GetClipLibraryQuery(guildId, filter, game, page), cancel)).Value;
        var (members, available) = await memberDirectory.GetMembersAsync(guildId, cancel);
        ViewData["NavGuildName"] = GuildName(guildId);
        return View("Clips", new ClipsPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, library, filters, zone,
            new MemberNames(members, available), watcher.Scanning(guildId), TakeBanner(), watcher.PostableChannels(guildId, member)));
    }

    /// <summary>Administrators see clips from every channel; everyone else only from channels they can open.</summary>
    private static IReadOnlyCollection<ulong>? ClipChannels(ulong guildId, Discord.Rest.RestGuildUser member, OutplayedClipWatcher watcher) =>
        member.GuildPermissions.Administrator ? null : watcher.VisibleChannels(guildId, member);

    [HttpPost("/clips/{guildId}/{clipId}/favorite")]
    public async Task<IActionResult> SetClipFavorite(ulong guildId, string clipId, bool server, bool favorite, string? back,
        [FromServices] OutplayedClipWatcher watcher)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var cancel = HttpContext.RequestAborted;
        // Only clips the member can see can be marked.
        if ((await sender.Send(new GetClipQuery(guildId, clipId, ClipChannels(guildId, member, watcher)), cancel)).Value is null)
            return NotFound();
        await sender.Send(new SetClipFavoriteCommand(guildId, clipId, member.Id, server, favorite), cancel);
        return Redirect(ClipBack(guildId, back) + "#clip-" + Uri.EscapeDataString(clipId));
    }

    /// <summary>Posts a clip the member can see in a text channel where they and the bot may post.</summary>
    [HttpPost("/clips/{guildId}/{clipId}/repost")]
    public async Task<IActionResult> RepostClip(ulong guildId, string clipId, ulong channelId, string? back, [FromServices] OutplayedClipWatcher watcher,
        [FromServices] DashboardNotices notices)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if ((await sender.Send(new GetClipQuery(guildId, clipId, ClipChannels(guildId, member, watcher)), HttpContext.RequestAborted)).Value is not { } clip)
            return NotFound();
        var result = await watcher.RepostAsync(clip, channelId, member);
        if (result == ClipRepost.Posted && clip.AuthorId != member.Id)
            await notices.AddAsync(guildId, clip.AuthorId, "ClipReposted", [clip.GameName, "#" + watcher.ChannelName(guildId, channelId), member.DisplayName],
                $"/clips/{guildId}#clip-{Uri.EscapeDataString(clipId)}", null, HttpContext.RequestAborted);
        TempData["MessageTitle"] = result switch
        {
            ClipRepost.Posted => text["Clips_Reposted", "#" + watcher.ChannelName(guildId, channelId)].Value,
            ClipRepost.NotAllowed => text["Clips_RepostDenied"].Value,
            ClipRepost.TooSoon => text["Clips_RepostTooSoon"].Value,
            _ => text["Clips_RepostFailed"].Value
        };
        TempData["MessageKind"] = result == ClipRepost.Posted ? "success" : "error";
        return Redirect(ClipBack(guildId, back) + "#clip-" + Uri.EscapeDataString(clipId));
    }

    [HttpPost("/clips/{guildId}/{clipId}/delete")]
    public async Task<IActionResult> DeleteClip(ulong guildId, string clipId, string? back, [FromServices] OutplayedClipWatcher watcher)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (!member.GuildPermissions.Administrator)
            return Forbid();
        var removed = (await sender.Send(new RemoveClipCommand(guildId, clipId), HttpContext.RequestAborted)).Value;
        if (removed is null)
            TempData["MessageTitle"] = text["Clips_DeleteMissing"].Value;
        else if (await watcher.DeleteMessageAsync(guildId, removed.ChannelId, removed.MessageId))
            TempData["MessageTitle"] = text["Clips_Deleted"].Value;
        else
        {
            TempData["MessageTitle"] = text["Clips_DeletedHere"].Value;
            TempData["Message"] = text["Clips_DeletedHereText"].Value;
            TempData["MessageKind"] = "error";
        }
        return Redirect(ClipBack(guildId, back));
    }

    [HttpPost("/clips/{guildId}/scan")]
    public async Task<IActionResult> ScanClips(ulong guildId, [FromServices] OutplayedClipWatcher watcher)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (!member.GuildPermissions.Administrator)
            return Forbid();
        bool started = watcher.StartScan(guildId);
        TempData["MessageTitle"] = text[started ? "Clips_ScanStarted" : "Clips_ScanBusy"].Value;
        TempData["MessageKind"] = started ? "success" : "info";
        return Redirect($"/clips/{guildId}");
    }

    /// <summary>Back to the clip page the button was on; only addresses of this server's clip pages are followed.</summary>
    private static string ClipBack(ulong guildId, string? back) =>
        back is { Length: > 0 } && back.StartsWith($"/clips/{guildId}", StringComparison.Ordinal) && !back.Contains("//", StringComparison.Ordinal)
            ? back : $"/clips/{guildId}";
}
