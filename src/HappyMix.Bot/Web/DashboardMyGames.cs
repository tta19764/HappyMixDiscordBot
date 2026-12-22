using System.Globalization;
using HappyMix.Bot.Services;
using System.Security.Cryptography;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Players;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <param name="DiscordSteam">The Steam account connected to the viewer's Discord profile, when sign-in could read it.</param>
/// <param name="ConnectionsChecked">Whether sign-in asked Discord for connections at all (older sessions didn't).</param>
public sealed record MyGamesPage(ulong GuildId, string GuildName, bool CanConfigure, MyGames Data, (string Id, string Name, bool Verified)? DiscordSteam,
    bool ConnectionsChecked, string Mark, string? Search, int Page, BannerModel? Banner, string Sort = "mark", DateTimeOffset? SyncedAt = null)
{
    /// <summary>Whether the viewer shares Dota 2 / CS2 / League of Legends stats with their groups.</summary>
    public bool SharesStats { get; init; }

    /// <summary>The viewer's stats and Riot accounts, for the Accounts and Stats sections.</summary>
    public HappyMix.Application.Stats.MyStats? Stats { get; init; }

    /// <summary>The platform shown first in Accounts: steam, riot or discord.</summary>
    public string Platform { get; init; } = "steam";

    public static readonly string[] Platforms = ["steam", "riot", "discord"];

    /// <summary>What the viewer plays: settings, the game now, and time per game this week and overall.</summary>
    public HappyMix.Application.Live.MyPlaying? Playing { get; init; }

    /// <summary>Whether this bot reads Discord "Playing" statuses at all.</summary>
    public bool DiscordStatuses { get; init; }

    /// <summary>List orders: by mark (the default), hours played, A–Z or recently played.</summary>
    public static readonly string[] Sorts = ["mark", "hours", "name", "recent"];

    /// <summary>The Steam App ID of a Steam game, for its picture; other games show a placeholder.</summary>
    public static string? SteamAppId(PlayerGame game) =>
        game.Provider == "steam" && game.ExternalId is { } appId && HappyMix.Bot.Services.SteamArt.IsAppId(appId) ? appId : null;

    /// <summary>The cover at Steam's fixed address; newer games fall back to <see cref="HappyMix.Bot.Services.SteamArt.Fallback"/>.</summary>
    public static string? Art(PlayerGame game) => SteamAppId(game) is { } appId ? HappyMix.Bot.Services.SteamArt.Header(appId) : null;

    public const int PageSize = 50;
    /// <summary>The most games "Load more" shows (and one Save accepts); past it, search or filter.</summary>
    public const int MaxListed = 500;
    public string Url => $"/games/{GuildId}";

    public IReadOnlyList<PlayerGame> Matching => Data.Games
        .Where(game => Mark switch { "want" => game.Preference == GamePreference.Want, "can" => game.Preference == GamePreference.Can,
            "wont" => game.Preference == GamePreference.Wont, _ => true })
        .Where(game => Search is null || game.Name.Contains(Search, StringComparison.CurrentCultureIgnoreCase))
        .Sorted(Sort).ToArray();

    public int Count(GamePreference? preference) => preference is { } value ? Data.Games.Count(game => game.Preference == value) : Data.Games.Count;

    public string Link(string? mark = null, int? page = null, string? search = null, string? sort = null)
    {
        var query = new List<string>();
        string m = mark ?? Mark;
        if (m != "all") query.Add("mark=" + m);
        if ((sort ?? Sort) is var order && order != "mark") query.Add("sort=" + order);
        if ((search ?? Search) is { Length: > 0 } q) query.Add("q=" + Uri.EscapeDataString(q));
        if ((page ?? 1) > 1) query.Add("page=" + (page ?? 1).ToString(CultureInfo.InvariantCulture));
        return Url + (query.Count > 0 ? "?" + string.Join('&', query) : "");
    }
}

internal static class PlayerGameOrder
{
    public static IEnumerable<PlayerGame> Sorted(this IEnumerable<PlayerGame> games, string sort)
    {
        var byName = StringComparer.CurrentCultureIgnoreCase;
        return sort switch
        {
            "hours" => games.OrderByDescending(game => game.PlaytimeMinutes ?? 0).ThenBy(game => game.Name, byName),
            "name" => games.OrderBy(game => game.Name, byName),
            "recent" => games.OrderByDescending(game => game.RecentMinutes ?? 0).ThenByDescending(game => game.PlaytimeMinutes ?? 0)
                .ThenBy(game => game.Name, byName),
            _ => games.OrderBy(game => game.Preference).ThenByDescending(game => game.RecentMinutes ?? 0)
                .ThenByDescending(game => game.PlaytimeMinutes ?? 0).ThenBy(game => game.Name, byName)
        };
    }
}

/// <summary>My games: the viewer's Steam link, their game list and their Want / Can / Won't marks.</summary>
public sealed partial class DashboardController
{
    private const string SteamStateCookie = "hm_steam_state";
    private const string TwinkMarker = ".twink";
    /// <summary>The sign-in was started on the new site, which adds the account and is shown again afterwards.</summary>
    private const string NewSiteMarker = ".app";

    /// <summary>
    /// The picture of a Steam game whose fixed header address failed (newer games): a redirect to the address Steam's
    /// store lists, or 404 when it has none. Browsers keep the answer for a day.
    /// </summary>
    [HttpGet("/steam-art/{appId}")]
    [ResponseCache(Duration = 86400, Location = ResponseCacheLocation.Client)]
    public async Task<IActionResult> SteamArtImage(string appId, [FromServices] HappyMix.Bot.Services.SteamArt art)
    {
        if (!HappyMix.Bot.Services.SteamArt.IsAppId(appId))
            return NotFound();
        return await art.HeaderAsync(appId, HttpContext.RequestAborted) is { } url ? Redirect(url) : NotFound();
    }

    [HttpGet("/games/{guildId}")]
    public async Task<IActionResult> MyGames(ulong guildId, string? mark, string? q, string? sort, string? platform, int page = 1)
    {
        if (await GetGroupActorAsync(guildId) is not ({ } actor, { } viewer, _))
            return NotMember();
        RememberServer(guildId);
        var data = (await sender.Send(new GetMyGamesQuery(actor.UserId), HttpContext.RequestAborted)).Value;
        string filter = mark is "want" or "can" or "wont" ? mark : "all";
        string? search = string.IsNullOrWhiteSpace(q) ? null : q.Trim()[..Math.Min(60, q.Trim().Length)];
        var stats = (await sender.Send(new HappyMix.Application.Stats.GetMyStatsQuery(actor.UserId), HttpContext.RequestAborted)).Value;
        return View("MyGames", new MyGamesPage(guildId, GuildName(guildId), viewer.CanConfigure, data, DiscordConnections.FromUser(User),
            DiscordConnections.Checked(User), filter, search, Math.Max(1, page), TakeGamesBanner(),
            MyGamesPage.Sorts.Contains(sort) ? sort! : "mark", DiscordProfileClaims.SyncedAt(User))
        {
            SharesStats = stats.Shares,
            Stats = stats,
            Platform = MyGamesPage.Platforms.Contains(platform) ? platform! : "steam",
            Playing = (await sender.Send(new HappyMix.Application.Live.GetMyPlayingQuery(actor.UserId,
                HappyMix.Application.Stats.WeeklyDigests.WeekStart(TimeZoneInfo.ConvertTime(clock.UtcNow, await GetGuildZoneAsync(guildId, HttpContext.RequestAborted)).DateTime)),
                HttpContext.RequestAborted)).Value,
            DiscordStatuses = HappyMix.Bot.Services.LivePresenceWatcher.Enabled(HttpContext.RequestServices.GetRequiredService<IConfiguration>())
        });
    }

    /// <summary>Showing what the viewer plays, and from which sources.</summary>
    [HttpPost("/games/{guildId}/playing")]
    public Task<IActionResult> SetPlaying(ulong guildId, bool share, bool steam, bool discordStatus) =>
        GamesActionAsync(guildId, userId => sender.Send(new HappyMix.Application.Live.SetPlaySettingsCommand(userId, share, steam, discordStatus), HttpContext.RequestAborted),
            settings => text[settings.Share ? "MyPlay_Saved" : "MyPlay_SavedOff"].Value, $"/games/{guildId}#playing");

    /// <summary>"Don't count this" for one game, or counting it again.</summary>
    [HttpPost("/games/{guildId}/playing/hide")]
    public Task<IActionResult> HidePlayed(ulong guildId, string? game, bool hide = true) =>
        GamesActionAsync(guildId, userId => sender.Send(new HappyMix.Application.Live.HidePlayedGameCommand(userId, game ?? "", hide), HttpContext.RequestAborted),
            _ => text[hide ? "MyPlay_Hidden" : "MyPlay_Unhidden", game ?? ""].Value, $"/games/{guildId}#playing");

    /// <summary>Links a Riot account by Riot ID and League of Legends server.</summary>
    [HttpPost("/games/{guildId}/riot")]
    public Task<IActionResult> LinkRiot(ulong guildId, string? riotId, string? region) =>
        GamesActionAsync(guildId, userId => sender.Send(new LinkRiotCommand(userId, riotId ?? "", region ?? "", guildId), HttpContext.RequestAborted),
            account => text["Games_RiotLinked", account.RiotId].Value, RiotReturn(guildId));

    [HttpPost("/games/{guildId}/riot/remove")]
    public Task<IActionResult> RemoveRiot(ulong guildId, string? puuid) =>
        GamesActionAsync(guildId, async userId => Done(await sender.Send(new UnlinkRiotCommand(userId, puuid ?? ""), HttpContext.RequestAborted)),
            _ => text["Games_AccountRemoved"].Value, RiotReturn(guildId));

    [HttpPost("/games/{guildId}/riot/main")]
    public Task<IActionResult> SetMainRiot(ulong guildId, string? puuid) =>
        GamesActionAsync(guildId, async userId => Done(await sender.Send(new SetMainRiotCommand(userId, puuid ?? ""), HttpContext.RequestAborted)),
            _ => text["Games_MainChanged"].Value, RiotReturn(guildId));

    /// <summary>Shows or hides one Riot account's League of Legends stats in the viewer's groups.</summary>
    [HttpPost("/games/{guildId}/riot/stats")]
    public Task<IActionResult> SetRiotStats(ulong guildId, string? puuid, bool show) =>
        GamesActionAsync(guildId, async userId => Done(await sender.Send(new SetRiotStatsCommand(userId, puuid ?? "", show, guildId), HttpContext.RequestAborted)),
            _ => text[show ? "Games_RiotShown" : "Games_RiotHidden"].Value, RiotReturn(guildId));

    private static string RiotReturn(ulong guildId) => $"/games/{guildId}?platform=riot#accounts";

    private static HappyMix.Domain.Abstractions.Result<bool> Done(HappyMix.Domain.Abstractions.Result result) =>
        result.IsSuccess ? HappyMix.Domain.Abstractions.Result.Success(true) : HappyMix.Domain.Abstractions.Result.Failure<bool>(result.Error);

    [HttpPost("/games/{guildId}/steam")]
    public Task<IActionResult> LinkSteam(ulong guildId, string? steam, bool twink) =>
        GamesActionAsync(guildId, userId => sender.Send(new LinkSteamCommand(userId, steam ?? "", twink), HttpContext.RequestAborted),
            account => text[account.IsMain ? "Games_SteamLinked" : "Games_TwinkLinked"].Value, $"/games/{guildId}#steam");

    /// <summary>Makes one of the viewer's Steam accounts the main one.</summary>
    [HttpPost("/games/{guildId}/steam/main")]
    public Task<IActionResult> SetMainSteam(ulong guildId, string? steamId) =>
        GamesActionAsync(guildId, async userId => (await sender.Send(new SetMainSteamCommand(userId, steamId ?? ""), HttpContext.RequestAborted)) is { IsSuccess: true }
                ? HappyMix.Domain.Abstractions.Result.Success(true)
                : HappyMix.Domain.Abstractions.Result.Failure<bool>(new("Players.SteamNotLinked", "Link your Steam account first.")),
            _ => text["Games_MainChanged"].Value, $"/games/{guildId}#steam");

    /// <summary>Names one of the viewer's Steam accounts.</summary>
    [HttpPost("/games/{guildId}/steam/label")]
    public Task<IActionResult> SetSteamLabel(ulong guildId, string? steamId, string? label) =>
        GamesActionAsync(guildId, async userId =>
        {
            var result = await sender.Send(new SetSteamLabelCommand(userId, steamId ?? "", label), HttpContext.RequestAborted);
            return result.IsSuccess ? HappyMix.Domain.Abstractions.Result.Success(true) : HappyMix.Domain.Abstractions.Result.Failure<bool>(result.Error);
        }, _ => text["Games_AccountRenamed"].Value, $"/games/{guildId}#steam");

    /// <summary>Removes one Steam account (a twink, or the main one when there are others).</summary>
    [HttpPost("/games/{guildId}/steam/remove")]
    public Task<IActionResult> RemoveSteamAccount(ulong guildId, string? steamId) =>
        GamesActionAsync(guildId, async userId =>
        {
            var result = await sender.Send(new UnlinkSteamCommand(userId, steamId ?? ""), HttpContext.RequestAborted);
            return result.IsSuccess ? HappyMix.Domain.Abstractions.Result.Success(true) : HappyMix.Domain.Abstractions.Result.Failure<bool>(result.Error);
        }, _ => text["Games_AccountRemoved"].Value, $"/games/{guildId}#steam");

    [HttpPost("/games/{guildId}/steam/discord")]
    public Task<IActionResult> LinkDiscordSteam(ulong guildId) =>
        GamesActionAsync(guildId, async userId => DiscordConnections.FromUser(User) is { } connected
                ? await sender.Send(new LinkDiscordSteamCommand(userId, connected.Id, connected.Verified), HttpContext.RequestAborted)
                : HappyMix.Domain.Abstractions.Result.Failure<SteamAccount>(new("Players.NoDiscordSteam", "Your Discord profile has no Steam connection.")),
            account => text["Games_SteamLinked"].Value);

    /// <summary>Starts Steam sign-in. A one-time state value in a cookie ties the answer to this browser.</summary>
    [HttpGet("/games/{guildId}/steam/signin")]
    public async Task<IActionResult> SteamSignIn(ulong guildId, bool twink, bool app)
    {
        if (await GetDiscordMemberAsync(guildId) is null)
            return NotMember();
        string state = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
        // Where it started and whether the account is added as a twink rides along in the cookie, so Steam's return address stays as it was.
        Response.Cookies.Append(SteamStateCookie, app ? state + NewSiteMarker : twink ? state + TwinkMarker : state, new CookieOptions
        {
            HttpOnly = true, SameSite = SameSiteMode.Lax, Secure = Request.IsHttps, MaxAge = TimeSpan.FromMinutes(10), Path = $"/games/{guildId}"
        });
        string origin = $"{Request.Scheme}://{Request.Host}";
        return Redirect(SteamIds.SignInUrl($"{origin}/games/{guildId}/steam/return?state={state}", origin + "/"));
    }

    [HttpGet("/games/{guildId}/steam/return")]
    public async Task<IActionResult> SteamSignInReturn(ulong guildId, string? state)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        string? expected = Request.Cookies[SteamStateCookie];
        bool twink = expected?.EndsWith(TwinkMarker, StringComparison.Ordinal) == true;
        bool app = expected?.EndsWith(NewSiteMarker, StringComparison.Ordinal) == true;
        if (twink || app)
            expected = expected![..^(app ? NewSiteMarker : TwinkMarker).Length];
        Response.Cookies.Delete(SteamStateCookie, new CookieOptions { Path = $"/games/{guildId}" });
        if (expected is null || state is null || !CryptographicOperations.FixedTimeEquals(System.Text.Encoding.ASCII.GetBytes(expected), System.Text.Encoding.ASCII.GetBytes(state)))
        {
            if (app)
                return Redirect(AppAccounts(guildId, "failed"));
            SetGamesBanner("error", text["That_didn_t_work"].Value, text.Message("Steam didn't confirm the sign-in. Try again.").Value);
            return Redirect($"/games/{guildId}");
        }
        var response = Request.Query.Where(pair => pair.Key.StartsWith("openid.", StringComparison.Ordinal))
            .ToDictionary(pair => pair.Key, pair => pair.Value.ToString(), StringComparer.Ordinal);
        string returnTo = $"{Request.Scheme}://{Request.Host}/games/{guildId}/steam/return";
        var result = await sender.Send(new VerifySteamCommand(member.Id, response, returnTo, twink || app), HttpContext.RequestAborted);
        if (app)
            return Redirect(AppAccounts(guildId, result.IsSuccess ? "linked" : result.Error.Code switch
            {
                "Players.SteamVerifiedElsewhere" => "taken",
                "Players.SteamTooMany" => "full",
                _ => "failed"
            }));
        SetGamesBanner(result.IsSuccess ? "success" : "error", result.IsSuccess ? text["Games_SteamVerified"].Value : text["That_didn_t_work"].Value,
            result.IsFailure ? text.Message(result.Error.Description).Value : null);
        return Redirect($"/games/{guildId}");
    }

    /// <summary>The new site's accounts, which say how the sign-in went.</summary>
    private static string AppAccounts(ulong guildId, string outcome) => $"/app/servers/{guildId}/my-games/accounts?steam={outcome}";

    [HttpPost("/games/{guildId}/steam/unlink")]
    public Task<IActionResult> UnlinkSteam(ulong guildId) =>
        GamesActionAsync(guildId, async userId =>
        {
            var result = await sender.Send(new UnlinkSteamCommand(userId), HttpContext.RequestAborted);
            return result.IsSuccess ? HappyMix.Domain.Abstractions.Result.Success(true) : HappyMix.Domain.Abstractions.Result.Failure<bool>(result.Error);
        }, _ => text["Games_SteamUnlinked"].Value);

    [HttpPost("/games/{guildId}/import")]
    public Task<IActionResult> ImportSteamGames(ulong guildId, [FromServices] PollMessages polls) =>
        GamesActionAsync(guildId, async userId =>
        {
            var result = await sender.Send(new ImportSteamGamesCommand(userId), HttpContext.RequestAborted);
            // Games now owned count as "Already have" in the groups' open buy votes.
            if (result.IsSuccess)
                await polls.SyncBuyVotesAsync(userId, HttpContext.RequestAborted);
            return result;
        }, import => text["Games_Imported", import.Added, import.Updated].Value);

    [HttpPost("/games/{guildId}/add")]
    public Task<IActionResult> AddPlayerGame(ulong guildId, string? name, string? steam, string? provider, string? externalId, int preference = 1) =>
        GamesActionAsync(guildId, userId => sender.Send(new AddPlayerGameCommand(userId, name ?? "", steam, provider, externalId, (GamePreference)preference),
            HttpContext.RequestAborted), game => text["Games_Added", game.Name].Value);

    [HttpPost("/games/{guildId}/mark")]
    public Task<IActionResult> MarkPlayerGame(ulong guildId, string? key, int preference, string? returnUrl) =>
        GamesActionAsync(guildId, userId => sender.Send(new SetGamePreferenceCommand(userId, key ?? "", (GamePreference)preference), HttpContext.RequestAborted),
            game => text["Games_Marked", game.Name].Value, returnUrl);

    /// <summary>
    /// The Save button: each listed game posts <c>k{i}</c> (its key) and <c>m{i}</c> (the chosen mark), so one save
    /// covers the whole page and nothing changes until it is pressed.
    /// </summary>
    [HttpPost("/games/{guildId}/marks")]
    public Task<IActionResult> SavePlayerGameMarks(ulong guildId, string? returnUrl)
    {
        var marks = new Dictionary<string, GamePreference>(StringComparer.Ordinal);
        foreach (var (name, value) in Request.Form)
            if (name.Length > 1 && name[0] == 'k' && int.TryParse(name.AsSpan(1), NumberStyles.None, CultureInfo.InvariantCulture, out int index)
                && value.ToString() is { Length: > 0 } key && marks.Count < MyGamesPage.MaxListed
                && int.TryParse(Request.Form["m" + index.ToString(CultureInfo.InvariantCulture)], NumberStyles.None, CultureInfo.InvariantCulture, out int mark))
                marks[key] = (GamePreference)mark;
        return GamesActionAsync(guildId, userId => sender.Send(new SetGamePreferencesCommand(userId, marks), HttpContext.RequestAborted),
            changed => changed == 0 ? text["Games_NothingChanged"].Value : text["Games_MarksSaved", changed].Value, returnUrl);
    }

    [HttpPost("/games/{guildId}/stats")]
    public Task<IActionResult> ShareGameStats(ulong guildId, bool share, bool pick, string[]? accounts) =>
        GamesActionAsync(guildId, async userId => HappyMix.Domain.Abstractions.Result.Success(await ShareStatsAsync(userId, guildId, share, pick, accounts)),
            mine => text[mine.Shares ? "Stats_Shared" : "Stats_Unshared"].Value, $"/games/{guildId}#stats");

    /// <summary>
    /// The sharing form: the plain switch, or (with several Steam accounts) the Steam accounts to show; none turns sharing off unless a Riot account is shown.
    /// </summary>
    private async Task<HappyMix.Application.Stats.MyStats> ShareStatsAsync(ulong userId, ulong guildId, bool share, bool pick, string[]? accounts) =>
        (pick
            ? await sender.Send(new HappyMix.Application.Stats.SetStatsAccountsCommand(userId, accounts ?? [], guildId), HttpContext.RequestAborted)
            : await sender.Send(new HappyMix.Application.Stats.SetStatsSharingCommand(userId, share, guildId), HttpContext.RequestAborted)).Value;

    [HttpPost("/games/{guildId}/remove")]
    public Task<IActionResult> RemovePlayerGame(ulong guildId, string? key, string? returnUrl) =>
        GamesActionAsync(guildId, async userId =>
        {
            var result = await sender.Send(new RemovePlayerGameCommand(userId, key ?? ""), HttpContext.RequestAborted);
            return result.IsSuccess ? HappyMix.Domain.Abstractions.Result.Success(true) : HappyMix.Domain.Abstractions.Result.Failure<bool>(result.Error);
        }, _ => text["Games_Removed"].Value, returnUrl);

    private async Task<IActionResult> GamesActionAsync<T>(ulong guildId, Func<ulong, Task<HappyMix.Domain.Abstractions.Result<T>>> action,
        Func<T, string> success, string? returnUrl = null)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var result = await action(member.Id);
        SetGamesBanner(result.IsSuccess ? "success" : "error", result.IsSuccess ? success(result.Value) : text["That_didn_t_work"].Value,
            result.IsFailure ? text.Message(result.Error.Description).Value : null);
        string fallback = $"/games/{guildId}";
        return Redirect(returnUrl is { Length: > 0 } back && Url.IsLocalUrl(back) && back.StartsWith(fallback, StringComparison.Ordinal) ? back : fallback);
    }

    private void SetGamesBanner(string kind, string title, string? body)
    {
        TempData["GamesBannerKind"] = kind;
        TempData["GamesBannerTitle"] = title;
        TempData["GamesBannerText"] = body;
    }

    private BannerModel? TakeGamesBanner() => TempData["GamesBannerTitle"] is string title
        ? new BannerModel(TempData["GamesBannerKind"] as string ?? "success", title, TempData["GamesBannerText"] as string)
        : null;
}
