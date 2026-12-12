using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Guilds;
using HappyMix.Application.Watch;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>A group's watchlist section, or a person's own list on the Profile page (<see cref="BaseUrl"/> set).</summary>
public sealed record WatchModel(ulong GuildId, Guid GroupId, WatchBoard Board, string Language, string? Error, string? BaseUrl = null)
{
    public string Url => BaseUrl ?? $"/groups/{GuildId}/{GroupId}/watch";
    public string ItemUrl(WatchItem item) => $"{Url}/{item.Id}";
    public bool Personal => BaseUrl is not null;

    /// <summary>How the person viewing hears about new episodes, on group lists and on their own.</summary>
    public EpisodeDelivery Delivery { get; init; } = new(0);

    /// <summary>For a personal list: which of the person's groups also track each title, and how far they are.</summary>
    public IReadOnlyDictionary<Guid, IReadOnlyList<string>> Trackers { get; init; } = new Dictionary<Guid, IReadOnlyList<string>>();
}

/// <summary>A title on one of the person's groups' watchlists, offered for their own list.</summary>
public sealed record WatchSuggestion(Guid GroupId, string GroupName, WatchEntry Entry, bool OnMyList);

/// <summary>The Profile page's Watch list tab: the person's own list and titles from their groups.</summary>
public sealed record ProfileWatchPage(ulong GuildId, string GuildName, bool IsAdmin, WatchModel Mine, IReadOnlyList<(Guid Id, string Name)> Groups,
    IReadOnlyList<WatchSuggestion> Suggestions, string Group, string Kind)
{
    public static readonly string[] Kinds = ["all", "series", "anime", "film"];

    /// <summary>The same title on two lists: the catalog id when both have one, otherwise the title.</summary>
    public static string Key(WatchItem item) => item.Source is { } source && item.ExternalId is { } id
        ? source + ":" + id : "title:" + item.Title.Trim().ToUpperInvariant();
}

public sealed partial class DashboardController
{
    /// <summary>Catalog search for the vote and watchlist forms. Members only; queries go to the public catalogs.</summary>
    [HttpGet("/media/{guildId}/search")]
    public async Task<IActionResult> SearchMedia(ulong guildId, string? kind, string? q, [FromServices] IMediaCatalog catalog)
    {
        if (await GetDiscordMemberAsync(guildId) is null)
            return StatusCode(StatusCodes.Status403Forbidden);
        string language = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
        var results = await catalog.SearchAsync(kind ?? "", q ?? "", HttpContext.RequestAborted);
        return Json(results.Select(item => new
        {
            kind = item.Kind, source = item.Source, id = item.ExternalId, title = item.Title, url = item.Url, image = item.ImageUrl,
            details = PollMessages.Details(item, language),
            steam = item.SteamAppId
        }));
    }

    [HttpPost("/groups/{guildId}/{groupId:guid}/watch")]
    public async Task<IActionResult> AddWatchItem(ulong guildId, Guid groupId, string? kind, string? title, string? url, string? source, string? externalId)
    {
        if (await GetGroupActorAsync(guildId) is not ({ } actor, _, _))
            return NotMember();
        var (success, error) = await AddWatchAsync(actor, groupId, kind, title, url, source, externalId);
        return WatchRedirect(guildId, groupId, success, error);
    }

    [HttpPost("/groups/{guildId}/{groupId:guid}/watch/{itemId:guid}")]
    public async Task<IActionResult> UpdateWatchItem(ulong guildId, Guid groupId, Guid itemId, string? action, WatchStatus? status,
        int? season, int? episode, string? position, bool notifyOff, int notifyDelay, string? notifyAt)
    {
        if (await GetGroupActorAsync(guildId) is not ({ } actor, _, _))
            return NotMember();
        var (success, error) = action == "notify" ? await NotifyAsync(actor, groupId, itemId, notifyOff, notifyDelay, notifyAt)
            : await UpdateWatchAsync(actor, groupId, itemId, action, status, season, episode, position);
        return WatchRedirect(guildId, groupId, success, error);
    }

    /// <summary>The Profile page's Watch list tab: your own list, and titles your groups watch to add to it.</summary>
    [HttpGet("/profile/{guildId}/watch")]
    public async Task<IActionResult> ProfileWatch(ulong guildId, string? group, string? kind)
    {
        if (await GetGroupActorAsync(guildId) is not ({ } actor, _, _) || await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        Guid personal = PersonalWatchlist.IdFor(actor.UserId);
        var board = (await sender.Send(new GetWatchlistQuery(actor, personal), cancel)).Value;
        var groups = await sender.Send(new GetVisibleGroupsQuery(actor, MembersOnly: true), cancel) is { IsSuccess: true } visible
            ? visible.Value.OrderBy(item => item.Name, StringComparer.CurrentCultureIgnoreCase).Select(item => (item.Id, item.Name)).ToArray()
            : [];
        var mineKeys = board.Entries.Select(entry => ProfileWatchPage.Key(entry.Item)).ToHashSet(StringComparer.Ordinal);
        var all = new List<WatchSuggestion>();
        foreach (var (id, name) in groups)
            if (await sender.Send(new GetWatchlistQuery(actor, id), cancel) is { IsSuccess: true } list)
                all.AddRange(list.Value.Entries.Select(entry => new WatchSuggestion(id, name, entry, mineKeys.Contains(ProfileWatchPage.Key(entry.Item)))));

        // Which groups also track each title on my list, and how far they are.
        var trackers = board.Entries.ToDictionary(entry => entry.Item.Id, entry => (IReadOnlyList<string>)all
            .Where(other => ProfileWatchPage.Key(other.Entry.Item) == ProfileWatchPage.Key(entry.Item))
            .Select(other => other.GroupName + " (" + WatchProgress(other.Entry.Item) + ")").ToArray());

        string chosenGroup = group is { Length: > 0 } && groups.Any(item => item.Id.ToString() == group) ? group : "all";
        string chosenKind = ProfileWatchPage.Kinds.Contains(kind) ? kind! : "all";
        var shown = all.Where(item => chosenGroup == "all" || item.GroupId.ToString() == chosenGroup)
            .Where(item => chosenKind == "all" || item.Entry.Item.Kind == chosenKind)
            .OrderBy(item => item.OnMyList).ThenBy(item => item.Entry.Item.Status switch { WatchStatus.Watching => 0, WatchStatus.Planned => 1, WatchStatus.Watched => 2, _ => 3 })
            .ThenBy(item => item.Entry.Item.Title, StringComparer.CurrentCultureIgnoreCase).ToArray();

        var mine = new WatchModel(guildId, personal, board, System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName,
            TempData["WatchError"] as string, $"/profile/{guildId}/watch") { Trackers = trackers, Delivery = await EpisodeDeliveryOfAsync(actor.UserId) };
        ViewData["NavGuildName"] = GuildName(guildId);
        return View("ProfileWatch", new ProfileWatchPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, mine, groups, shown,
            chosenGroup, chosenKind));
    }

    [HttpPost("/profile/{guildId}/watch")]
    public async Task<IActionResult> AddMyWatchItem(ulong guildId, string? kind, string? title, string? url, string? source, string? externalId, string? returnUrl)
    {
        if (await GetGroupActorAsync(guildId) is not ({ } actor, _, _))
            return NotMember();
        var (success, error) = await AddWatchAsync(actor, PersonalWatchlist.IdFor(actor.UserId), kind, title, url, source, externalId);
        return MyWatchRedirect(guildId, success, error, returnUrl);
    }

    [HttpPost("/profile/{guildId}/watch/{itemId:guid}")]
    public async Task<IActionResult> UpdateMyWatchItem(ulong guildId, Guid itemId, string? action, WatchStatus? status, int? season, int? episode, string? position,
        bool notifyOff, int notifyDelay, string? notifyAt)
    {
        if (await GetGroupActorAsync(guildId) is not ({ } actor, _, _))
            return NotMember();
        Guid list = PersonalWatchlist.IdFor(actor.UserId);
        var (success, error) = action == "notify" ? await NotifyAsync(actor, list, itemId, notifyOff, notifyDelay, notifyAt)
            : await UpdateWatchAsync(actor, list, itemId, action, status, season, episode, position);
        return MyWatchRedirect(guildId, success, error, null);
    }

    private string WatchProgress(WatchItem item) => item.Status switch
    {
        WatchStatus.Watched => text["Watch_Status_Watched"].Value,
        WatchStatus.Dropped => text["Watch_Status_Dropped"].Value,
        WatchStatus.Planned => text["Watch_Status_Planned"].Value,
        _ => WatchKinds.HasEpisodes(item.Kind) ? text["Watch_Next", item.Season, item.Episode].Value : text["Watch_Status_Watching"].Value
    };

    private async Task<(string? Success, string? Error)> AddWatchAsync(GroupActor actor, Guid groupId, string? kind, string? title, string? url,
        string? source, string? externalId)
    {
        MediaRef? reference = source is { Length: > 0 } && externalId is { Length: > 0 } ? new MediaRef(source, externalId) : null;
        var result = await sender.Send(new AddWatchItemCommand(actor, groupId, kind ?? "", reference, url, title), HttpContext.RequestAborted);
        return (result.IsSuccess ? text["Watch_Added", result.Value.Title].Value : null, result.IsFailure ? text.Message(result.Error.Description).Value : null);
    }

    private async Task<(string? Success, string? Error)> UpdateWatchAsync(GroupActor actor, Guid groupId, Guid itemId, string? action, WatchStatus? status,
        int? season, int? episode, string? position)
    {
        var command = action switch
        {
            "next" => new UpdateWatchItemCommand(actor, groupId, itemId, NextEpisode: true),
            "finish" => new UpdateWatchItemCommand(actor, groupId, itemId, Finish: true),
            "status" => new UpdateWatchItemCommand(actor, groupId, itemId, Status: status),
            "progress" => new UpdateWatchItemCommand(actor, groupId, itemId, Season: season, Episode: episode, Position: position ?? ""),
            "remove" => null,
            _ => new UpdateWatchItemCommand(actor, groupId, itemId)
        };
        if (command is null)
        {
            var removed = await sender.Send(new RemoveWatchItemCommand(actor, groupId, itemId), HttpContext.RequestAborted);
            return (removed.IsSuccess ? text["Watch_Removed"].Value : null, removed.IsFailure ? text.Message(removed.Error.Description).Value : null);
        }
        var result = await sender.Send(command, HttpContext.RequestAborted);
        return (result.IsSuccess ? text["Watch_Saved"].Value : null, result.IsFailure ? text.Message(result.Error.Description).Value : null);
    }

    private async Task<(string? Success, string? Error)> NotifyAsync(GroupActor actor, Guid groupId, Guid itemId, bool off, int delay, string? at)
    {
        var result = await sender.Send(new SetWatchNotifyCommand(actor, groupId, itemId, off, delay, at), HttpContext.RequestAborted);
        return (result.IsSuccess ? text["Watch_NotifySaved"].Value : null, result.IsFailure ? text.Message(result.Error.Description).Value : null);
    }

    private RedirectResult MyWatchRedirect(ulong guildId, string? success, string? error, string? returnUrl)
    {
        if (success is not null)
            ProfileBanner("success", success);
        if (error is not null)
            TempData["WatchError"] = error;
        string back = $"/profile/{guildId}/watch";
        return Redirect(returnUrl is { Length: > 0 } && returnUrl.StartsWith(back, StringComparison.Ordinal) ? returnUrl : back + "#watchlist");
    }

    private async Task<WatchModel?> LoadWatchlistAsync(ulong guildId, GroupActor actor, Guid groupId)
    {
        var board = await sender.Send(new GetWatchlistQuery(actor, groupId), HttpContext.RequestAborted);
        return board.IsFailure ? null : new WatchModel(guildId, groupId, board.Value,
            System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName, TempData["WatchError"] as string)
            { Delivery = await EpisodeDeliveryOfAsync(actor.UserId) };
    }

    private async Task<EpisodeDelivery> EpisodeDeliveryOfAsync(ulong userId) =>
        (await HttpContext.RequestServices.GetRequiredService<IWatchStore>().DeliveriesAsync([userId], HttpContext.RequestAborted))
            .GetValueOrDefault(userId) ?? new EpisodeDelivery(userId);

    /// <summary>The viewer's own choice of how new-episode notices reach them; it covers every list they follow.</summary>
    [HttpPost("/profile/{guildId}/episode-notices")]
    public async Task<IActionResult> SaveEpisodeDelivery(ulong guildId, string? mode, bool personal, string? returnUrl, [FromServices] IWatchStore store)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var current = await EpisodeDeliveryOfAsync(member.Id);
        EpisodeDelivery changed;
        string saved;
        if (personal)
        {
            var choice = Enum.TryParse<PersonalEpisodeMode>(mode, out var parsed) && Enum.IsDefined(parsed) ? parsed : PersonalEpisodeMode.Bell;
            changed = current with { Personal = choice, GuildId = guildId };
            saved = text["Watch_PersonalDeliverySaved_" + choice].Value;
        }
        else
        {
            var choice = Enum.TryParse<EpisodeDeliveryMode>(mode, out var parsed) && Enum.IsDefined(parsed) ? parsed : EpisodeDeliveryMode.GroupChannel;
            changed = current with { Mode = choice };
            saved = text["Watch_DeliverySaved_" + choice].Value;
        }
        await store.SaveDeliveryAsync(changed, HttpContext.RequestAborted);
        if (returnUrl is { Length: > 0 } && Url.IsLocalUrl(returnUrl) && returnUrl.StartsWith($"/groups/{guildId}/", StringComparison.Ordinal))
        {
            TempData["GroupBannerTitle"] = saved;
            return Redirect(returnUrl);
        }
        return MyWatchRedirect(guildId, saved, null, returnUrl);
    }

    private RedirectResult WatchRedirect(ulong guildId, Guid groupId, string? success, string? error)
    {
        if (success is not null)
            TempData["GroupBannerTitle"] = success;
        if (error is not null)
            TempData["WatchError"] = error;
        return Redirect($"/groups/{guildId}/{groupId}#watchlist");
    }
}
