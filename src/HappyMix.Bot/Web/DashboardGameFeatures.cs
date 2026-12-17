using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Phasmophobia;
using HappyMix.Application.Stats;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>
/// A game with features on the Game features pages: its address key, Steam app and the features it has.
/// A <paramref name="Placeholder"/> game has no features yet: its card and page say they are coming.
/// </summary>
/// <param name="ArtUrl">The picture for a game that isn't on Steam; Steam games use their store header.</param>
public sealed record GameFeatureInfo(string Key, string Name, string AppId, string[] Features, bool Placeholder = false, string? ArtUrl = null)
{
    public string Art => ArtUrl ?? SteamArt.Header(AppId);
    /// <summary>Where the picture is asked for again when the first address fails (Steam's store lists newer headers elsewhere).</summary>
    public string ArtFallback => ArtUrl ?? SteamArt.Fallback(AppId);
}

/// <summary>The games that have features. New games are added here and get a card and a page of their own.</summary>
public static class GameFeatureCatalog
{
    public static readonly GameFeatureInfo Dota2 = new("dota-2", "Dota 2", GameStats.DotaAppId, ["stats", "members", "meta", "recaps", "digest", "week", "items"]);
    public static readonly GameFeatureInfo Cs2 = new("cs2", "Counter-Strike 2", GameStats.Cs2AppId, ["stats", "recaps", "digest", "week", "utility", "items"]);
    public static readonly GameFeatureInfo Phasmophobia = new("phasmophobia", "Phasmophobia", "739630", ["ghosts", "finder", "maps"]);
    /// <summary>League of Legends isn't on Steam: its stats come from linked Riot accounts.</summary>
    public static readonly GameFeatureInfo Lol = new("league-of-legends", LolStats.Name, "", ["stats", "members", "matches", "mastery"],
        ArtUrl: "https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Ahri_0.jpg");
    public static readonly IReadOnlyList<GameFeatureInfo> All = [Dota2, Cs2, Lol, Phasmophobia];

    public static GameFeatureInfo? Find(string? key) => All.FirstOrDefault(game => string.Equals(game.Key, key, StringComparison.OrdinalIgnoreCase));
}

/// <summary>One game card: what is set up for the viewer and the server.</summary>
public sealed record GameCardModel(GameFeatureInfo Game, IReadOnlyList<string> Status);

/// <summary>The Game features list: games with features, searchable, as cards, a table or a compact list.</summary>
public sealed record GamesPage(ulong GuildId, string GuildName, bool IsAdmin, IReadOnlyList<GameCardModel> Games, string? Query, string View, BannerModel? Banner)
{
    public static readonly string[] Views = ["cards", "table", "list"];
}

/// <summary>One game's features page, divided into tabs.</summary>
/// <param name="DefaultTab">The tab shown when the address names none: the meta when a search was made, otherwise your stats.</param>
public sealed record GameFeaturesPage(ulong GuildId, string GuildName, bool IsAdmin, GameFeatureInfo Game, GameFeatures Data,
    IReadOnlyList<(ulong Id, string Name)> Channels, string TimeZone, BannerModel? Banner, string DefaultTab = "stats")
{
    public string Url => $"/game-features/{GuildId}/{Game.Key}";

    /// <summary>The Members tab (Dota 2): everyone on the server who shares their stats.</summary>
    public ServerStatsModel? Server { get; init; }
}

/// <summary>
/// The Phasmophobia page: the ghost database and the evidence finder. Each ghost carries, as JSON, every evidence set a
/// contract can show for it (see <see cref="EvidenceFinder.ShownSets"/>), so the page filters instantly with the
/// server's rules instead of a copy of them in JavaScript.
/// </summary>
public sealed record PhasmophobiaPage(ulong GuildId, string GuildName, bool IsAdmin, GameFeatureInfo Game, IReadOnlyList<Ghost> Ghosts,
    IReadOnlyList<PhasmoMap> Maps)
{
    /// <summary>For admins: the newest patch on Steam (null when it couldn't be read) and whether each data set needs a look.</summary>
    public PhasmoDataReport? DataReport { get; init; }

    public string Url => $"/game-features/{GuildId}/{Game.Key}";

    private static readonly System.Text.Json.JsonSerializerOptions Json = new(System.Text.Json.JsonSerializerDefaults.Web);

    /// <summary>
    /// The sets keyed by evidence number ("0"–"3"), each with forced evidence kept ("on") and not ("off"):
    /// <c>{"2":{"on":[["dots","uv"]],"off":[...]}}</c>.
    /// </summary>
    public static string Sets(Ghost ghost) => System.Text.Json.JsonSerializer.Serialize(
        Enumerable.Range(0, 4).ToDictionary(count => count.ToString(System.Globalization.CultureInfo.InvariantCulture), count => new
        {
            on = EvidenceFinder.ShownSets(ghost, new FinderInput(new Dictionary<string, EvidenceMark>(), count)).Select(Order).ToArray(),
            off = EvidenceFinder.ShownSets(ghost, new FinderInput(new Dictionary<string, EvidenceMark>(), count, ForcedEvidence: false)).Select(Order).ToArray()
        }), Json);

    private static string[] Order(IEnumerable<string> set) => set.OrderBy(id => id, StringComparer.Ordinal).ToArray();
}

/// <summary>The League of Legends page: the viewer's Riot accounts with their cards, last matches and mastery.</summary>
public sealed record LolPage(ulong GuildId, string GuildName, bool IsAdmin, GameFeatureInfo Game, MyStats Mine, DateTimeOffset Now, BannerModel? Banner)
{
    public string Url => $"/game-features/{GuildId}/{Game.Key}";

    /// <summary>The Members tab: everyone on the server who shares their stats.</summary>
    public ServerStatsModel? Server { get; init; }
}

/// <summary>A game's Members tab: the cards of everyone on the server who shares their stats, each with its match history.</summary>
public sealed record ServerStatsModel(ulong GuildId, ServerStats Stats, MemberNames Names, ulong ViewerId);

/// <summary>One member's CS2 details on the Members tab: the FACEIT card of one Steam account and the member's saved matches.</summary>
public sealed record Cs2MemberModel(Cs2Profile Profile, string SteamId, IReadOnlyList<PlayerMatch> Matches, DateTimeOffset Now);

/// <summary>One League of Legends account's match list.</summary>
/// <param name="Own">The viewer's own account (on their own page), marked "you" in the match tables.</param>
/// <param name="Members">Server members' accounts by puuid, with the name to show in the match tables.</param>
/// <param name="Aram">ARAM players by puuid (see <see cref="LolStats.AramPlayers"/>); null: worked out from this account alone.</param>
/// <param name="AramAction">Where each match's Find ARAM players button posts; null: no button.</param>
public sealed record LolMatchesModel(LolProfile Profile, string? Own = null, IReadOnlyDictionary<string, string>? Members = null,
    IReadOnlyDictionary<string, int>? Aram = null, string? AramAction = null);

/// <summary>One League of Legends card: an account's rank, form, averages and champions.</summary>
/// <param name="Mine">The viewer's own card (shows how to fix a missing card instead of a plain state).</param>
/// <param name="Name">The heading: the member's name on a group, the Riot ID on the viewer's own pages.</param>
/// <param name="Together">On a group: games with other members over the last two weeks.</param>
public sealed record LolCardModel(string Name, RiotAccount? Account, CachedStats? Stats, bool Mine, DateTimeOffset Now, bool Shares = true,
    WinRecord? Together = null)
{
    public LolProfile? Profile => GameStats.Read<LolProfile>(Stats);
}

/// <summary>Every player of one League of Legends match.</summary>
/// <param name="Members">Group members' accounts in the match, by puuid, with the name to show.</param>
/// <param name="Aram">Linked accounts that played ARAM in their latest matches: puuid to how many of them.</param>
/// <param name="Own">The viewer's own account on the personal page, marked "you".</param>
/// <param name="AramAction">Where the Find ARAM players button posts (with the match id); null: no button.</param>
public sealed record LolMatchPlayersModel(LolMatch Match, string? DataVersion, IReadOnlyDictionary<string, string> Members, IReadOnlyDictionary<string, int> Aram,
    string? Own = null, bool Open = false, string? AramAction = null);

/// <summary>The viewer's own stat cards with the sharing switch and Refresh, as on the Game features pages.</summary>
/// <param name="Only">Show only this game's card (each game's page shows its own).</param>
/// <summary>The extra Dota 2 lines on a stats card: role, medal change, form, averages and, on a group, best teammates.</summary>
public sealed record DotaMoreModel(DotaProfile Profile, DateTimeOffset Now, IReadOnlyList<(string Name, int Games, int Wins)> Teammates);

/// <summary>
/// The stats sharing form: a switch, or with several linked Steam accounts one box per account (none checked = off).
/// </summary>
public sealed record StatsShareModel(string Action, bool Shares, IReadOnlyList<HappyMix.Application.Abstractions.Players.SteamAccount> Accounts,
    string? ReturnAnchor = null);

/// <param name="ShowShare">Whether the sharing form is shown above the cards (My games shows it once for every game).</param>
public sealed record OwnStatsModel(ulong GuildId, MyStats Mine, string ShareUrl, string RefreshUrl, DateTimeOffset Now, StatsGame? Only = null,
    bool ShowShare = true);

public sealed partial class DashboardController
{
    private const string FeaturesBanner = "FeaturesBanner";
    private const string GamesViewCookie = "hm_games_view";

    [HttpGet("/game-features/{guildId}")]
    public async Task<IActionResult> GameFeatures(ulong guildId, string? q, string? view)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        // Meta searches used to live here: send old links to the Dota 2 page with the same filters.
        if (Request.Query.ContainsKey("patch") || Request.Query.ContainsKey("role") || Request.Query.ContainsKey("rank"))
            return Redirect($"/game-features/{guildId}/{GameFeatureCatalog.Dota2.Key}{Request.QueryString}#meta");
        RememberServer(guildId);

        if (view is not null && GamesPage.Views.Contains(view))
            Response.Cookies.Append(GamesViewCookie, view, new CookieOptions
            {
                Expires = DateTimeOffset.UtcNow.AddYears(1), Secure = Request.IsHttps, SameSite = SameSiteMode.Lax, Path = "/"
            });
        string chosen = view is not null && GamesPage.Views.Contains(view) ? view
            : Request.Cookies[GamesViewCookie] is { } saved && GamesPage.Views.Contains(saved) ? saved : "cards";

        var mine = (await sender.Send(new GetMyStatsQuery(member.Id), HttpContext.RequestAborted)).Value;
        var meta = (await sender.Send(new GetDotaMetaSettingsQuery(guildId), HttpContext.RequestAborted)).Value;
        string search = q?.Trim() ?? "";
        var cards = GameFeatureCatalog.All
            .Where(game => search.Length == 0 || game.Name.Contains(search, StringComparison.CurrentCultureIgnoreCase))
            .Select(game => new GameCardModel(game, Status(game, mine, meta)))
            .ToArray();
        return View("GameFeatures", new GamesPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, cards,
            search.Length == 0 ? null : search, chosen, TakeFeaturesBanner()));
    }

    [HttpGet("/game-features/{guildId}/{game}")]
    public async Task<IActionResult> GameFeaturePage(ulong guildId, string game, MetaPatch? patch, int? role, MetaRank? rank, MetaSort? sort, double? minPick)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (GameFeatureCatalog.Find(game) is not { } info)
            return NotFound();
        RememberServer(guildId);
        if (info == GameFeatureCatalog.Lol)
            return View("LeagueOfLegends", new LolPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, info,
                (await sender.Send(new GetMyStatsQuery(member.Id), HttpContext.RequestAborted)).Value, clock.UtcNow, TakeFeaturesBanner())
            {
                Server = await ServerStatsAsync(guildId, member.Id, StatsGame.Lol)
            });
        if (info == GameFeatureCatalog.Phasmophobia)
        {
            bool admin = member.GuildPermissions.Administrator;
            var culture = System.Globalization.CultureInfo.CurrentUICulture;
            PhasmoDataReport? report = null;
            if (admin)
            {
                var latest = await HttpContext.RequestServices.GetRequiredService<HappyMix.Bot.Services.PhasmoPatches>().LatestAsync(HttpContext.RequestAborted);
                report = new PhasmoDataReport(latest, PhasmoDataChecks.All.Select(check => HappyMix.Bot.Services.DataCheckStatus.For(check, latest)).ToArray());
            }
            return View("Phasmophobia", new PhasmophobiaPage(guildId, GuildName(guildId), admin, info, GhostDatabase.For(culture), MapDatabase.For(culture))
            {
                DataReport = report
            });
        }

        GameFeatures data;
        bool searched = patch is not null || role is not null || rank is not null || sort is not null || minPick is not null;
        if (info == GameFeatureCatalog.Dota2)
        {
            // The search runs only from its Search button (a GET with filters); otherwise the saved post filters are shown.
            MetaFilter? filter = !searched ? null
                : new MetaFilter(patch ?? MetaPatch.Current, role is >= 0 and <= 5 ? role.Value : 0, rank ?? MetaRank.All, sort ?? MetaSort.Score,
                    minPick is { } pick && DotaMetas.MinPickRates.Contains(pick) ? pick : 1);
            data = (await sender.Send(new GetGameFeaturesQuery(guildId, member.Id, filter), HttpContext.RequestAborted)).Value;
        }
        else
        {
            var mine = (await sender.Send(new GetMyStatsQuery(member.Id), HttpContext.RequestAborted)).Value;
            data = new GameFeatures(mine, DotaMetaSettings.Default(guildId), null, null, clock.UtcNow);
        }
        var channels = discord.GetGuild(guildId)?.TextChannels.OrderBy(channel => channel.Position).Select(channel => (channel.Id, channel.Name)).ToArray()
            ?? [];
        return View("GameFeature", new GameFeaturesPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, info, data, channels,
            (await GetGuildZoneAsync(guildId, HttpContext.RequestAborted)).Id, TakeFeaturesBanner(), searched ? "meta" : "stats")
        {
            Server = info == GameFeatureCatalog.Dota2 ? await ServerStatsAsync(guildId, member.Id, StatsGame.Dota2)
                : info == GameFeatureCatalog.Cs2 ? await ServerStatsAsync(guildId, member.Id, StatsGame.Cs2) : null
        });
    }

    /// <summary>The Members tab: the server's members (from Discord) and the cards of those who share.</summary>
    private async Task<ServerStatsModel> ServerStatsAsync(ulong guildId, ulong viewerId, StatsGame game)
    {
        var (profiles, available) = await memberDirectory.GetMembersAsync(guildId, HttpContext.RequestAborted);
        var stats = (await sender.Send(new GetServerStatsQuery(guildId, profiles.Values.Where(profile => !profile.IsBot).Select(profile => profile.Id).Append(viewerId).Distinct().ToArray(), game),
            HttpContext.RequestAborted)).Value;
        return new ServerStatsModel(guildId, stats, new MemberNames(profiles, available), viewerId);
    }

    [HttpPost("/game-features/{guildId}/{game}/stats/share")]
    public async Task<IActionResult> ShareStatsFromFeatures(ulong guildId, string game, bool share, bool pick, string[]? accounts)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var mine = await ShareStatsAsync(member.Id, guildId, share, pick, accounts);
        return FeaturesDone(guildId, game, "stats", text[mine.Shares ? "Stats_Shared" : "Stats_Unshared"].Value);
    }

    /// <summary>Find ARAM players on one League of Legends match, then back to the tab it was pressed on.</summary>
    [HttpPost("/game-features/{guildId}/league-of-legends/aram")]
    public async Task<IActionResult> FindAramFromFeatures(ulong guildId, string? matchId, string? back)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var (title, failed) = await FindAramAsync(member.Id, matchId);
        return FeaturesDone(guildId, GameFeatureCatalog.Lol.Key, back is "members" or "stats" ? back : "matches", title, failed: failed);
    }

    /// <summary>Runs Find ARAM players and words the result for the banner.</summary>
    private async Task<(string Title, bool Failed)> FindAramAsync(ulong userId, string? matchId)
    {
        var result = await sender.Send(new FindAramPlayersCommand(userId, matchId ?? ""), HttpContext.RequestAborted);
        if (!result.IsSuccess)
            return (text.Message(result.Error.Description).Value, true);
        var found = result.Value;
        string title = found.Checked == 0 && found.Left == 0
            ? text["Lol_AramAlreadyChecked", found.Aram].Value
            : text["Lol_AramFound", found.Checked, found.Aram].Value;
        return (found.Left > 0 ? title + " " + text["Lol_AramMore", found.Left].Value : title, false);
    }

    [HttpPost("/game-features/{guildId}/{game}/stats/refresh")]
    public async Task<IActionResult> RefreshStatsFromFeatures(ulong guildId, string game)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        await sender.Send(new RefreshMyStatsCommand(member.Id, guildId), HttpContext.RequestAborted);
        return FeaturesDone(guildId, game, "stats", text["Stats_Refreshed"].Value);
    }

    [HttpPost("/game-features/{guildId}/dota-meta")]
    public async Task<IActionResult> SaveDotaMeta(ulong guildId, MetaSchedule schedule, ulong? channel, DayOfWeek day, int hour, int count = DotaMetas.DefaultCount,
        MetaRank postRank = MetaRank.All, MetaPatch postPatch = MetaPatch.Current, MetaSort postSort = MetaSort.Score, double postMinPick = 1)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (!member.GuildPermissions.Administrator)
            return Forbid();
        var result = await sender.Send(new SaveDotaMetaCommand(guildId, schedule, channel is > 0 ? channel : null, day, hour, count, postRank, postPatch,
            postSort, postMinPick), HttpContext.RequestAborted);
        return result.IsSuccess
            ? FeaturesDone(guildId, GameFeatureCatalog.Dota2.Key, "posting", text["Meta_Saved"].Value)
            : FeaturesDone(guildId, GameFeatureCatalog.Dota2.Key, "posting", text["That_didn_t_work"].Value, text.Message(result.Error.Description).Value, failed: true);
    }

    /// <summary>Creates a #dota-meta channel under "Bot Notifications" and makes it the meta channel.</summary>
    [HttpPost("/game-features/{guildId}/dota-meta/channel")]
    public async Task<IActionResult> CreateDotaMetaChannel(ulong guildId, [FromServices] NotificationChannels channels)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (!member.GuildPermissions.Administrator)
            return Forbid();
        string dota = GameFeatureCatalog.Dota2.Key;
        if (discord.GetGuild(guildId) is not { } guild)
            return FeaturesDone(guildId, dota, "posting", text["That_didn_t_work"].Value, text["Meta_NoGuild"].Value, failed: true);
        try
        {
            var created = await channels.CreateAsync(guild, "dota-meta", text["Meta_ChannelTopic"].Value);
            var saved = (await sender.Send(new GetDotaMetaSettingsQuery(guildId), HttpContext.RequestAborted)).Value;
            await sender.Send(new SaveDotaMetaCommand(guildId, saved.Schedule, created.Id, saved.Day, saved.Hour, saved.Count, saved.Rank, saved.Patch,
                saved.Sort, saved.MinPickRate), HttpContext.RequestAborted);
            return FeaturesDone(guildId, dota, "posting", text["Meta_ChannelCreated", "#" + created.Name].Value);
        }
        catch (Discord.Net.HttpException error)
        {
            return FeaturesDone(guildId, dota, "posting", text["That_didn_t_work"].Value,
                text["Meta_ChannelFailed", error.DiscordCode?.ToString() ?? error.HttpCode.ToString()].Value, failed: true);
        }
    }

    [HttpPost("/game-features/{guildId}/dota-meta/post")]
    public async Task<IActionResult> PostDotaMetaNow(ulong guildId)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (!member.GuildPermissions.Administrator)
            return Forbid();
        var result = await sender.Send(new PostDotaMetaCommand(guildId), HttpContext.RequestAborted);
        string dota = GameFeatureCatalog.Dota2.Key;
        return result.IsSuccess
            ? FeaturesDone(guildId, dota, "posting", text["Meta_Posted"].Value)
            : FeaturesDone(guildId, dota, "posting", text["That_didn_t_work"].Value, text.Message(result.Error.Description).Value, failed: true);
    }

    /// <summary>Short status lines for a game card: your sharing and the server's posts.</summary>
    private List<string> Status(GameFeatureInfo game, MyStats mine, DotaMetaSettings meta)
    {
        if (game.Placeholder)
            return [text["Features_StatusSoon"].Value];
        if (game == GameFeatureCatalog.Phasmophobia)
            return [text["Phasmo_Status", GhostDatabase.Ghosts.Count, MapDatabase.Maps.Count].Value];
        var lines = new List<string> { text[mine.Shares ? "Features_StatusSharing" : "Features_StatusNotSharing"].Value };
        if (game == GameFeatureCatalog.Dota2)
            lines.Add(meta.Schedule == MetaSchedule.Off || meta.ChannelId is null
                ? text["Features_StatusMetaOff"].Value
                : text["Features_StatusMeta", text[$"Meta_Schedule_{meta.Schedule}"].Value].Value);
        if (game == GameFeatureCatalog.Cs2 && !mine.Cs2Enabled)
            lines.Add(text["Features_StatusCs2Off"].Value);
        if (game == GameFeatureCatalog.Lol)
            lines.Add(!mine.RiotEnabled ? text["Features_StatusRiotOff"].Value
                : mine.Riot.Count == 0 ? text["Features_StatusNoRiot"].Value : text["Features_StatusRiot", mine.Riot.Count].Value);
        return lines;
    }

    private BannerModel? TakeFeaturesBanner() => TempData[FeaturesBanner] is string title
        ? new BannerModel(TempData[FeaturesBanner + "Kind"] as string ?? "success", title, TempData[FeaturesBanner + "Text"] as string)
        : null;

    private RedirectResult FeaturesDone(ulong guildId, string game, string anchor, string title, string? body = null, bool failed = false)
    {
        TempData[FeaturesBanner] = title;
        TempData[FeaturesBanner + "Text"] = body;
        TempData[FeaturesBanner + "Kind"] = failed ? "error" : "success";
        string key = GameFeatureCatalog.Find(game)?.Key ?? GameFeatureCatalog.Dota2.Key;
        return Redirect($"/game-features/{guildId}/{key}#{anchor}");
    }
}

/// <summary>The admin card on the Phasmophobia page: the newest game patch and whether the built-in data needs re-checking.</summary>
public sealed record PhasmoDataReport(HappyMix.Bot.Services.GamePatch? Patch, IReadOnlyList<HappyMix.Bot.Services.DataCheckStatus> Checks)
{
    public bool NeedsCheck => Checks.Any(check => check.NeedsCheck);

    /// <summary>
    /// What a dismissal covers: the newest patch and the data check dates. A new patch or a new data check shows the
    /// card again.
    /// </summary>
    public string DismissKey => string.Join('|', Patch?.Title ?? "", Patch?.Date.ToUnixTimeSeconds().ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "",
        string.Join(',', Checks.Select(check => check.Check.Id + ":" + check.Check.CheckedOn.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture))));
}
