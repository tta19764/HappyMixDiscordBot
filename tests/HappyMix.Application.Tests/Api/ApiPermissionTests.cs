using System.Net;
using System.Net.Http.Json;
using System.Reflection;
using System.Text.Json;
using HappyMix.Api;
using HappyMix.Application.Events;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Guilds;
using HappyMix.Application.Polls;
using Microsoft.AspNetCore.Mvc;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class ApiPermissionTests
{
    private static readonly string[] Reads =
    [
        "", "people", "commands", "navigation", "pins", "bar", "notices", "home/layout", "home/yours", "home/needs", "home/happening", "home/next", "home/groups", "home/week",
        "home/voice", "home/soundpad", "home/free", "home/clips", "clips?view=all", "clips/channels", "soundpad", "coins", "looks", "coins/board?period=week",
        "esports/cs2/week", "esports/dota-2/teams", "esports/cs2/stages", "anime/now", "anime/next", "anime/announced", "anime/watchlists", "news", "news/posts",
        "games/stats/cs2", "games/dota2/meta", "games/dota2/combos?size=3&roles=1&heroes=41", "games/battlegrounds", "games/phasmophobia", "games/phasmophobia/maps", "games/cs2/faceit", "games/cs2/faceit/maps?members=1", "games/cs2/lineups",
        "events", "events/groups", "votes", "votes/form", "media?kind=game&text=", "availability/week", "availability/days", "availability/board?people=1&people=2",
        "availability/voice", "groups", "members/1/card", "members/1/profile", "me/share", "me/activity?days=7", "me/accounts",
        "members", "members/games", "members/birthdays", "leaderboard",
        "me/games", "me/play", "me/game-accounts", "me/stats",
        "inventory", "inventory/items", "inventory/changes", "inventory/market", "inventory/alerts", "inventory/board", "inventory/queue", "parcels",
        "calendar?from=2026-12-01&to=2026-12-31", "calendar/releases?from=2026-12-01&to=2026-12-31", "calendar/celebrations", "calendar/vacations", "places", "streaks", "barotrauma/crew", "barotrauma/mods", "barotrauma/mods/file", "barotrauma/wiki"
    ];

    /// <summary>Reads of one thing, which these tests don't have.</summary>
    private static readonly string[] ReadsOfOne = [$"events/{Guid.Empty}", $"groups/{Guid.Empty}", $"groups/{Guid.Empty}/week", $"groups/{Guid.Empty}/stats",
        $"groups/{Guid.Empty}/watchlist", $"groups/{Guid.Empty}/image", "members/1/card/picture", $"parcels/{Guid.Empty}/road", "backgrounds", $"backgrounds/{Guid.Empty}/picture", $"groups/{Guid.Empty}/notifications", $"events/{Guid.Empty}/notifications", "clips/none", "game-pictures/1", "games/battlegrounds/patches/1", "games/battlegrounds/pictures/none/art",
        $"soundpad/sounds/{Guid.Empty}/audio", $"soundpad/sounds/{Guid.Empty}/picture", "games/cs2/lineups/maps/mirage/image"];

    /// <summary>Reads for administrators only.</summary>
    private static readonly string[] AdminReads = ["roles", "settings", "settings/cs2/teams?text=navi", "settings/soundpad/sounds", "settings/members", "settings/members/1",
        "logs?level=debug&period=all", "logs/file", "activity?days=7", "activity/idle?days=30", "membership", "account-links", "coins/penalties", "looks/manage", "games/dota2/meta/posts", "games/phasmophobia/data", "games/cs2/lineups/channels", "barotrauma/crew/roles"];

    /// <summary>Asks about two accounts these tests can't link.</summary>
    private const string LinkPreview = "account-links/preview?primaryId=1&alternateId=1";

    /// <summary>Asks about an account that isn't linked.</summary>
    private const string UnlinkPreview = "me/accounts/1/unlink";

    /// <summary>For the bot's owners only, administrators or not.</summary>
    private static readonly string[] OwnerReads = ["bot/settings", "bot/jobs", "bot/queues", "bot/limits"];

    private static readonly (HttpMethod Method, string Path, object? Body)[] OwnerWrites =
    [
        (HttpMethod.Patch, "bot/settings", new { changes = new Dictionary<string, string> { ["logs.days"] = "30" } }),
        (HttpMethod.Post, "bot/jobs/coins/run", null),
        (HttpMethod.Put, "bot/jobs/coins", new { minutes = 10 })
    ];

    private static readonly (HttpMethod Method, string Path, object? Body, bool AdminOnly)[] Writes =
    [
        (HttpMethod.Put, "pins", Array.Empty<object>(), false),
        (HttpMethod.Put, "bar", Array.Empty<string>(), false),
        (HttpMethod.Post, "notices/read", null, false),
        (HttpMethod.Put, "me/birthday", new { month = 2, day = 30 }, false),
        (HttpMethod.Delete, "me/birthday", null, false),
        (HttpMethod.Put, "me/birthday-alerts", new { days = new[] { 1 } }, false),
        (HttpMethod.Put, "me/episode-notices", new { mode = "off" }, false),
        (HttpMethod.Put, "me/stats", new { shares = false }, false),
        (HttpMethod.Put, "me/share", new { parts = new[] { "x" } }, false),
        (HttpMethod.Delete, "me/share", null, false),
        (HttpMethod.Post, "me/share/posts", new { channelId = "1", parts = Array.Empty<string>() }, false),
        (HttpMethod.Put, "inventory/alerts", new { game = "cs2", marketName = "x", target = "1" }, false),
        (HttpMethod.Delete, "inventory/alerts/00000000-0000-0000-0000-000000000001", null, false),
        (HttpMethod.Post, "inventory/alerts/00000000-0000-0000-0000-000000000001/restore", null, false),
        (HttpMethod.Post, "parcels", new { number = "20450000000022" }, false),
        (HttpMethod.Post, "parcels/check", null, false),
        (HttpMethod.Put, "parcels/phone", new { phone = "0501234567" }, false),
        (HttpMethod.Put, "parcels/key", new { key = "x" }, false),
        (HttpMethod.Delete, "parcels/key", null, false),
        (HttpMethod.Put, "parcels/messages", new { found = true, moving = true, ready = true, received = true, problem = true, dm = true, bell = true }, false),
        (HttpMethod.Post, "parcels/messages/test", null, false),
        (HttpMethod.Put, "parcels/00000000-0000-0000-0000-000000000001/label", new { label = "x" }, false),
        (HttpMethod.Put, "parcels/00000000-0000-0000-0000-000000000001/phone", new { phone = "0501234567" }, false),
        (HttpMethod.Delete, "parcels/00000000-0000-0000-0000-000000000001", null, false),
        (HttpMethod.Post, "parcels/00000000-0000-0000-0000-000000000001/restore", null, false),
        (HttpMethod.Post, "calendar/celebrations", new { name = "x", month = 1, day = 1 }, false),
        (HttpMethod.Put, "calendar/celebrations/00000000-0000-0000-0000-000000000001", new { name = "x", month = 1, day = 1 }, false),
        (HttpMethod.Delete, "calendar/celebrations/00000000-0000-0000-0000-000000000001", null, false),
        (HttpMethod.Put, "calendar/celebrations/Easter/shown", new { shown = false }, true),
        (HttpMethod.Post, "roles/order/preview", new { before = new[] { "61", "70", "66", "67", "60", "64" }, order = new[] { "61", "70", "66", "67", "60", "64" } }, true),
        (HttpMethod.Put, "roles/order", new { before = new[] { "61", "70", "66", "67", "60", "64" }, order = new[] { "61", "70", "66", "67", "60", "64" } }, true),
        (HttpMethod.Post, "roles", new { name = "x", hoisted = false, mentionable = false, rights = Array.Empty<string>(), shown = "auto" }, true),
        (HttpMethod.Put, "roles/60", new { name = "Captain", hoisted = false, mentionable = false, rights = Array.Empty<string>(), shown = "auto" }, true),
        (HttpMethod.Put, "roles/60/set", new { set = "display" }, true),
        (HttpMethod.Post, "roles/60/raise", null, true),
        (HttpMethod.Put, "roles/60/people", new { add = new[] { "1" }, remove = Array.Empty<string>() }, true),
        (HttpMethod.Put, "roles/people/1", new { add = Array.Empty<string>(), remove = new[] { "60" } }, true),
        (HttpMethod.Post, "roles/people/1/rights/preview", new { rights = new[] { "kickMembers" } }, true),
        (HttpMethod.Put, "roles/people/1/rights", new { rights = Array.Empty<string>() }, true),
        (HttpMethod.Post, "roles/64/merge", new { into = "60" }, true),
        (HttpMethod.Delete, "roles/60", null, true),
        (HttpMethod.Put, "roles/advice", new { key = "Unused:60", dismissed = true }, true),
        (HttpMethod.Post, "roles/presets", new { name = "x", rights = Array.Empty<string>() }, true),
        (HttpMethod.Delete, "roles/presets/00000000-0000-0000-0000-000000000001", null, true),
        (HttpMethod.Post, "calendar/vacations", new { from = "2026-12-24", to = "2026-12-20" }, false),
        (HttpMethod.Put, "calendar/vacations/00000000-0000-0000-0000-000000000001", new { from = "2026-12-24", to = "2026-12-20" }, false),
        (HttpMethod.Delete, "calendar/vacations/00000000-0000-0000-0000-000000000001", null, false),
        (HttpMethod.Post, "places/find", new { text = "https://example.com" }, false),
        (HttpMethod.Post, "places", new { place = new { name = "x", kind = "cafe", latitude = 99.0, longitude = 0.0 }, visit = new { day = "2026-12-20", stars = 0 } }, false),
        (HttpMethod.Put, "places/00000000-0000-0000-0000-000000000001", new { name = "x", kind = "cafe", latitude = 99.0, longitude = 0.0 }, false),
        (HttpMethod.Delete, "places/00000000-0000-0000-0000-000000000001", null, false),
        (HttpMethod.Post, "places/00000000-0000-0000-0000-000000000001/visits", new { day = "2026-12-20", stars = 0 }, false),
        (HttpMethod.Put, "places/visits/00000000-0000-0000-0000-000000000001", new { day = "2026-12-20", stars = 0 }, false),
        (HttpMethod.Delete, "places/visits/00000000-0000-0000-0000-000000000001", null, false),
        (HttpMethod.Delete, "places/visits/00000000-0000-0000-0000-000000000001/me", null, false),
        (HttpMethod.Post, "streaks", new { name = "x", firstAt = 0, every = 7, target = "message", enabled = true, days = 0 }, false),
        (HttpMethod.Put, "streaks/00000000-0000-0000-0000-000000000001", new { name = "x", firstAt = 0, every = 0, target = "message", enabled = true, days = 0 }, false),
        (HttpMethod.Delete, "streaks/00000000-0000-0000-0000-000000000001", null, false),
        (HttpMethod.Put, "streaks/00000000-0000-0000-0000-000000000001/days/2026-12-20", null, false),
        (HttpMethod.Delete, "streaks/00000000-0000-0000-0000-000000000001/days/2026-12-20", null, false),
        (HttpMethod.Put, "barotrauma/crew/me", new { jobs = new[] { "captain", "captain" } }, false),
        (HttpMethod.Post, "barotrauma/mods", new { text = "nothing" }, false),
        (HttpMethod.Delete, "barotrauma/mods/2559634234", null, false),
        (HttpMethod.Put, "barotrauma/mods/order", new { modIds = Array.Empty<string>() }, false),
        (HttpMethod.Put, "barotrauma/mods/2559634234/vote", new { @for = true }, false),
        (HttpMethod.Put, "barotrauma/mods/mine", new { have = Array.Empty<string>(), haveNot = Array.Empty<string>() }, false),
        (HttpMethod.Post, "barotrauma/mods/2559634234/notes", new { text = "Hello" }, false),
        (HttpMethod.Delete, "barotrauma/mods/notes/0b0f3a56-2f0c-4d0e-9d3e-2f7a3b1c4d5e", null, false),
        (HttpMethod.Put, "barotrauma/mods/collection", new { link = "" }, false),
        (HttpMethod.Put, "barotrauma/crew/roles", new { jobs = Array.Empty<object>(), deleteUnused = false }, true),
        (HttpMethod.Put, "inventory/sharing", new { shares = true }, false),
        (HttpMethod.Put, "inventory/trade-link", new { link = "x" }, false),
        (HttpMethod.Delete, "inventory/trade-link/76561198000000001", null, false),
        (HttpMethod.Put, "inventory/currency", new { currency = "eur" }, false),
        (HttpMethod.Post, "me/games", new { name = "x", preference = "want" }, false),
        (HttpMethod.Put, "me/games/mark", new { key = "name:x", preference = "can" }, false),
        (HttpMethod.Post, "me/games/remove", new { key = "name:x" }, false),
        (HttpMethod.Post, "me/games/restore", new { key = "name:x" }, false),
        (HttpMethod.Post, "me/games/import", null, false),
        (HttpMethod.Put, "me/play", new { shares = true, usesSteam = true, usesDiscord = true }, false),
        (HttpMethod.Put, "me/play/games", new { game = "x", counts = true }, false),
        (HttpMethod.Post, "me/game-accounts/steam", new { profile = "" }, false),
        (HttpMethod.Post, "me/game-accounts/steam/from-discord", null, false),
        (HttpMethod.Put, "me/game-accounts/steam/1/main", null, false),
        (HttpMethod.Put, "me/game-accounts/steam/1/label", new { label = "x" }, false),
        (HttpMethod.Delete, "me/game-accounts/steam/1", null, false),
        (HttpMethod.Post, "me/game-accounts/riot", new { riotId = "", region = "euw1" }, false),
        (HttpMethod.Put, "me/game-accounts/riot/1/main", null, false),
        (HttpMethod.Delete, "me/game-accounts/riot/1", null, false),
        (HttpMethod.Put, "me/stats/accounts/1", new { shows = true }, false),
        (HttpMethod.Post, "me/stats/refresh", null, false),
        (HttpMethod.Post, "me/accounts/requests", null, false),
        (HttpMethod.Delete, $"me/accounts/requests/{Guid.Empty}", null, false),
        (HttpMethod.Post, $"me/accounts/requests/{Guid.Empty}/preview", new { token = "x" }, false),
        (HttpMethod.Post, $"me/accounts/requests/{Guid.Empty}/approve", new { token = "x" }, false),
        (HttpMethod.Put, $"events/{Guid.Empty}/notifications", new { enabled = false, language = "en", updates = true }, false),
        (HttpMethod.Delete, $"events/{Guid.Empty}/notifications", null, false),
        (HttpMethod.Delete, "me/accounts/1", null, false),
        (HttpMethod.Put, "card/picture", null, false),
        (HttpMethod.Delete, "card/picture", null, false),
        (HttpMethod.Delete, "members/1/card/picture", null, true),
        (HttpMethod.Post, "backgrounds?name=x", null, true),
        (HttpMethod.Put, $"backgrounds/{Guid.Empty}", new { name = "x" }, true),
        (HttpMethod.Delete, $"backgrounds/{Guid.Empty}", null, true),
        (HttpMethod.Put, "card", new { hidden = new[] { "voice" } }, false),
        (HttpMethod.Put, "home/layout", new { order = new[] { "clips" }, hidden = new[] { "yours:coins" } }, false),
        (HttpMethod.Put, "home/layout/default", new { order = new[] { "clips" }, hidden = Array.Empty<string>() }, true),
        (HttpMethod.Patch, "settings", new { changes = new Dictionary<string, string>() }, true),
        (HttpMethod.Post, "settings/cs2/channel", null, true),
        (HttpMethod.Post, "settings/esports/week", null, true),
        (HttpMethod.Post, "games/lol/matches/EUW1_1/aram", null, false),
        (HttpMethod.Put, "games/dota2/meta/posts", new { schedule = "off", day = "monday", hour = 12, count = 10, rank = "all", patch = "current", sort = "score", minPickRate = 1 }, true),
        (HttpMethod.Post, "games/dota2/meta/posts/channel", null, true),
        (HttpMethod.Post, "games/dota2/meta/posts/now", null, true),
        (HttpMethod.Post, "games/cs2/lineups", new { url = "https://example.com", map = "mirage", side = "t", kind = "smoke", landing = "Window" }, false),
        (HttpMethod.Put, $"games/cs2/lineups/{Guid.Empty}", new { map = "mirage", side = "t", kind = "smoke", landing = "Window" }, false),
        (HttpMethod.Delete, $"games/cs2/lineups/{Guid.Empty}", null, false),
        (HttpMethod.Put, "games/cs2/lineups/maps/mirage/positions", new { name = "New spot", shape = Array.Empty<object>() }, false),
        (HttpMethod.Delete, "games/cs2/lineups/maps/mirage/positions?name=Window", null, true),
        (HttpMethod.Put, "games/cs2/lineups/channels", new { maps = Array.Empty<object>() }, true),
        (HttpMethod.Post, "games/cs2/lineups/maps/mirage/channel", null, true),
        (HttpMethod.Post, "games/cs2/lineups/scan", null, true),
        (HttpMethod.Put, "settings/shop/60", new { pricePerHour = 5 }, true),
        (HttpMethod.Put, "settings/soundpad/bans/1", new { reason = "" }, true),
        (HttpMethod.Delete, "settings/soundpad/bans/1", null, true),
        (HttpMethod.Post, "settings/soundpad/sounds", (Func<HttpContent>)SoundForm, true),
        (HttpMethod.Put, $"settings/soundpad/sounds/{Guid.Empty}", (Func<HttpContent>)SoundForm, true),
        (HttpMethod.Delete, $"settings/soundpad/sounds/{Guid.Empty}", null, true),
        (HttpMethod.Post, "settings/soundpad/test", null, true),
        (HttpMethod.Post, "activity/idle/members/remove", new { ids = new[] { "1" }, idleDays = 30 }, true),
        (HttpMethod.Post, "activity/idle/channels/delete", new { ids = new[] { "51" }, idleDays = 30 }, true),
        (HttpMethod.Post, "membership/newcomers/1", new { decision = "regular" }, true),
        (HttpMethod.Put, "membership/regulars/1", new { regular = true }, true),
        (HttpMethod.Post, "membership/invites", new { channelId = "50", uses = 1, hours = 24 }, true),
        (HttpMethod.Post, "account-links", new { primaryId = "1", alternateId = "1" }, true),
        (HttpMethod.Put, "settings/members/1/inventory", new { currency = "eur", sharesValue = true }, true),
        (HttpMethod.Put, "settings/members/1/play", new { showsPlay = true, usesSteam = true, usesDiscord = true }, true),
        (HttpMethod.Put, "settings/members/1/stats", new { shares = true }, true),
        (HttpMethod.Put, $"events/{Guid.Empty}/dates/2026-12-24/answer", new { going = true }, false),
        (HttpMethod.Post, "events", new { requestId = Guid.NewGuid(), people = new[] { "2" }, title = "", date = "2027-01-04", start = "20:00", end = "22:00", recurrence = "once" }, false),
        (HttpMethod.Post, $"events/{Guid.Empty}/dates/2026-12-24/confirm", null, false),
        (HttpMethod.Post, $"events/{Guid.Empty}/confirm", null, false),
        (HttpMethod.Post, $"events/{Guid.Empty}/dates/2026-12-24/cancel", null, false),
        (HttpMethod.Post, $"events/{Guid.Empty}/cancel", null, false),
        (HttpMethod.Put, $"events/{Guid.Empty}/organizer", new { userId = "2" }, false),
        (HttpMethod.Post, "votes", new { requestId = Guid.NewGuid(), purpose = "choice", everyone = true, question = "", minutes = 60, multiple = false, coinVotes = false, postToGroupChannel = false }, false),
        (HttpMethod.Put, $"votes/{Guid.Empty}/extra", new { extra = 1 }, false),
        (HttpMethod.Post, $"votes/{Guid.Empty}/end", null, false),
        (HttpMethod.Put, "availability/week", new { days = Array.Empty<object>() }, false),
        (HttpMethod.Put, "availability/days/2026-12-24", new { spans = Array.Empty<object>() }, false),
        (HttpMethod.Delete, "availability/days/2026-12-24", null, false),
        (HttpMethod.Post, "availability/quiet", new { first = "2020-01-01", last = "2020-01-01" }, false),
        (HttpMethod.Delete, $"availability/quiet/{Guid.Empty}", null, false),
        (HttpMethod.Post, "availability/voice/suggestion/accept", null, false),
        (HttpMethod.Post, "availability/voice/suggestion/dismiss", null, false),
        (HttpMethod.Post, "availability/voice/work", new { days = Array.Empty<string>(), start = "09:00", end = "18:00" }, false),
        (HttpMethod.Delete, $"availability/voice/work/{Guid.Empty}", null, false),
        (HttpMethod.Put, $"votes/{Guid.Empty}/answer", new { positions = new[] { 0 } }, false),
        (HttpMethod.Put, $"groups/{Guid.Empty}/requests/1", new { approve = true }, false),
        (HttpMethod.Post, $"soundpad/sounds/{Guid.Empty}/play", null, false),
        (HttpMethod.Post, "soundpad/call", null, false),
        (HttpMethod.Post, "soundpad/leave", null, false),
        (HttpMethod.Post, "coins/rentals", new { roleId = "60" }, false),
        (HttpMethod.Post, "esports/cs2/bets", new { seriesId = 700, teamId = 3216, amount = 5 }, false),
        (HttpMethod.Post, "news", new { appId = 570, name = "Dota 2", kinds = Array.Empty<string>() }, false),
        (HttpMethod.Put, "news/570/follow", new { follows = true }, false),
        (HttpMethod.Put, "news/570/kinds", new { kinds = new[] { "press" } }, false),
        (HttpMethod.Delete, "news/570", null, false),
        (HttpMethod.Post, "looks/rentals", new { lookId = "badge-star" }, false),
        (HttpMethod.Put, "looks/rentals/1", new { renews = false, worn = false }, false),
        (HttpMethod.Put, "looks/manage/badge-star", new { price = 5, hidden = false }, true),
        (HttpMethod.Post, "looks/presents", new { userId = "1", lookId = "badge-star" }, true),
        (HttpMethod.Delete, "looks/presents/1", null, true),
        (HttpMethod.Delete, "coins/rentals/1", null, false),
        (HttpMethod.Post, "coins/appeals", new { entryId = 1 }, false),
        (HttpMethod.Post, "coins/penalties", new { userId = "1", amount = 5, reason = "Spam" }, true),
        (HttpMethod.Put, "clips/none/favorite", new { server = false, favorite = true }, false),
        (HttpMethod.Post, "clips/none/posts", new { channelId = "50" }, false),
        (HttpMethod.Post, "games/cs2/faceit/maps/posts", new { channelId = "50", members = new[] { "1" } }, false),
        (HttpMethod.Post, "games/cs2/faceit/room", new { link = "1-0a1b2c3d-1111-2222-3333-444455556666" }, false),
        (HttpMethod.Post, "games/dota2/combos/posts", new { channelId = "50", size = 2, rank = "all", sort = "strength", losing = false, count = 5 }, false),
        (HttpMethod.Delete, "clips/none", null, true),
        (HttpMethod.Post, "clips/scan", null, true),
        (HttpMethod.Post, "groups", new { name = "x", open = false }, false),
        (HttpMethod.Post, "groups/repair-roles", null, false),
        (HttpMethod.Delete, $"groups/{Guid.Empty}", null, false),
        (HttpMethod.Put, $"groups/{Guid.Empty}/invitation", new { accept = true }, false),
        (HttpMethod.Put, $"groups/{Guid.Empty}/request", null, false),
        (HttpMethod.Delete, $"groups/{Guid.Empty}/request", null, false),
        (HttpMethod.Post, $"groups/{Guid.Empty}/leave", null, false),
        (HttpMethod.Post, $"groups/{Guid.Empty}/invites", new { memberId = "2" }, false),
        (HttpMethod.Delete, $"groups/{Guid.Empty}/members/2", null, false),
        (HttpMethod.Post, $"groups/{Guid.Empty}/members/2/repair", null, false),
        (HttpMethod.Post, $"groups/{Guid.Empty}/games", new { name = "Chess" }, false),
        (HttpMethod.Put, $"groups/{Guid.Empty}/games/{Guid.Empty}", new { name = "Chess" }, false),
        (HttpMethod.Delete, $"groups/{Guid.Empty}/games/{Guid.Empty}", null, false),
        (HttpMethod.Put, $"groups/{Guid.Empty}/games/{Guid.Empty}/mark", new { mark = "want" }, false),
        (HttpMethod.Put, $"groups/{Guid.Empty}/suggestions/{Guid.Empty}", new { accept = true }, false),
        (HttpMethod.Put, $"groups/{Guid.Empty}/sharing", new { playing = true, stats = false }, false),
        (HttpMethod.Put, $"groups/{Guid.Empty}/about", new { description = "", tags = Array.Empty<string>(), open = true }, false),
        (HttpMethod.Put, $"groups/{Guid.Empty}/image", null, false),
        (HttpMethod.Delete, $"groups/{Guid.Empty}/image", null, false),
        (HttpMethod.Post, $"groups/{Guid.Empty}/stats/refresh", null, false),
        (HttpMethod.Post, $"groups/{Guid.Empty}/stats/matches/EUW1_1/aram", null, false),
        (HttpMethod.Post, $"groups/{Guid.Empty}/watchlist", new { kind = "series", title = "Dark" }, false),
        (HttpMethod.Put, $"groups/{Guid.Empty}/watchlist/{Guid.Empty}", new { next = true }, false),
        (HttpMethod.Delete, $"groups/{Guid.Empty}/watchlist/{Guid.Empty}", null, false),
        (HttpMethod.Put, $"groups/{Guid.Empty}/notifications/mine", new { choices = new { events = true, votes = true, joinRequests = true }, playing = false, episodes = "off" }, false),
        (HttpMethod.Put, $"groups/{Guid.Empty}/notifications/posts", new { channel = new { enabled = false, language = "en", updates = true, votes = true, episodes = true }, playing = true, results = true, weekly = true }, false),
        (HttpMethod.Post, $"groups/{Guid.Empty}/notifications/test", null, false)
    ];

    /// <summary>Forms can be sent once, so each request makes its own.</summary>
    private static MultipartFormDataContent SoundForm() => new()
    {
        { new ByteArrayContent([1, 2, 3]), "file", "horn.mp3" }, { new StringContent("Horn"), "name" }, { new StringContent("5"), "price" }, { new StringContent("100"), "volume" }
    };

    private static T[] List<T>(params T[] items) => items;

    private static string Url(string path) => (Base + path).TrimEnd('/');

    private static Task<HttpResponseMessage> SendAsync(HttpClient client, HttpMethod method, string path, object? body) =>
        client.SendAsync(new HttpRequestMessage(method, Url(path)) { Content = body is Func<HttpContent> form ? form() : body is null ? null : JsonContent.Create(body) });

    private static async Task<string?> CodeAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString();

    [Fact]
    public void EveryEndpointIsInTheseTests()
    {
        var controllers = typeof(ApiSetup).Assembly.GetTypes().Where(type => typeof(ControllerBase).IsAssignableFrom(type) && !type.IsAbstract).ToArray();
        // Nothing else answers people who aren't signed in; ProfileShareTests looks at what it says.
        Assert.Equal(["SharedProfileController"], controllers.Where(type => type.GetCustomAttribute<Microsoft.AspNetCore.Authorization.AllowAnonymousAttribute>() is not null).Select(type => type.Name));
        var actions = controllers.Where(type => type.Name is not ("SessionController" or "SharedProfileController"))
            .SelectMany(type => type.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)).ToArray();
        Assert.Equal(actions.Length, Reads.Length + ReadsOfOne.Length + AdminReads.Length + Writes.Length + OwnerReads.Length + OwnerWrites.Length + List(LinkPreview, UnlinkPreview).Length);
        Assert.All(actions, action => Assert.NotNull(action.DeclaringType!.GetCustomAttribute<ServerMemberAttribute>()));
    }

    [Fact]
    public async Task SignedOutCallersGet401AndNeverALoginPage()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(null);
        foreach (string path in Reads.Concat(ReadsOfOne).Concat(AdminReads).Concat(OwnerReads).Append(LinkPreview).Append(UnlinkPreview).Select(Url).Append("/api/v1/session").Append("/api/v1/servers"))
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(path)).StatusCode);
        foreach (var (method, path, body, _) in Writes)
            Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(client, method, path, body)).StatusCode);
    }

    [Fact]
    public async Task OutsidersGet403Everywhere()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Outsider);
        foreach (string path in Reads.Concat(ReadsOfOne).Concat(AdminReads).Concat(OwnerReads).Append(LinkPreview).Append(UnlinkPreview))
        {
            var response = await client.GetAsync(Url(path));
            Assert.Equal((path, HttpStatusCode.Forbidden), (path, response.StatusCode));
            Assert.Equal("not-a-member", await CodeAsync(response));
        }
        foreach (var (method, path, body, _) in Writes)
            Assert.Equal((path, HttpStatusCode.Forbidden), (path, (await SendAsync(client, method, path, body)).StatusCode));
        Assert.Equal(0, (await client.GetFromJsonAsync<JsonElement>("/api/v1/servers")).GetArrayLength());
    }

    [Theory]
    [InlineData(Member)]
    [InlineData(Admin)]
    [InlineData(Owner)]
    public async Task MembersReadEverythingInTheirServerOnly(ulong user)
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(user);
        foreach (string path in Reads)
        {
            var response = await client.GetAsync(Url(path));
            Assert.True(response.IsSuccessStatusCode, $"{path}: {response.StatusCode} {await response.Content.ReadAsStringAsync()}");
        }
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync($"/api/v1/servers/{OtherServer}/home/needs")).StatusCode);
    }

    [Theory]
    [InlineData(Member, false)]
    [InlineData(Owner, false)] // owning the bot gives no rights in a server
    [InlineData(Admin, true)]
    public async Task OnlyAdministratorsChangeTheServersDefault(ulong user, bool allowed)
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(user);
        foreach (string path in AdminReads)
            Assert.Equal(allowed ? HttpStatusCode.OK : HttpStatusCode.Forbidden, (await client.GetAsync(Url(path))).StatusCode);
        foreach (var (method, path, body, _) in Writes.Where(write => write.AdminOnly))
        {
            var response = await SendAsync(client, method, path, body);
            // Only the bot's owners change someone else's choices, and these tests have no sound to change, no clips, no invites, no accounts to link and no backgrounds.
            bool refused = allowed && (path is "backgrounds?name=x" or "membership/invites" or "account-links" or "clips/none" || path.StartsWith("settings/members", StringComparison.Ordinal) || method == HttpMethod.Put && (path.Contains("/sounds/", StringComparison.Ordinal) || path.StartsWith("backgrounds/", StringComparison.Ordinal)));
            Assert.Equal((path, allowed && !refused), (path, response.IsSuccessStatusCode));
            if (!allowed)
                Assert.Equal("not-an-administrator", await CodeAsync(response));
        }
    }

    [Theory]
    [InlineData(Member, false)]
    [InlineData(Admin, false)] // running a server gives no rights over the whole bot
    [InlineData(Owner, true)]
    public async Task OnlyTheBotsOwnersSeeAndChangeTheBot(ulong user, bool allowed)
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(user);
        foreach (string path in OwnerReads)
        {
            var response = await client.GetAsync(Url(path));
            Assert.Equal((path, allowed), (path, response.IsSuccessStatusCode));
            if (!allowed)
                Assert.Equal("not-the-bots-owner", await CodeAsync(response));
        }
        foreach (var (method, path, body) in OwnerWrites)
            Assert.Equal((path, allowed), (path, (await SendAsync(client, method, path, body)).IsSuccessStatusCode));
    }

    [Fact]
    public async Task WritesNeedTheAntiforgeryHeaderAndAskDiscordAgain()
    {
        await using var fixture = await CreateAsync();
        var without = await fixture.SignInAsync(Admin, token: false);
        foreach (var (method, path, body, _) in Writes)
        {
            var response = await SendAsync(without, method, path, body);
            Assert.Equal((path, HttpStatusCode.BadRequest), (path, response.StatusCode));
            Assert.Equal("antiforgery", await CodeAsync(response));
        }
        var client = await fixture.SignInAsync(Admin);
        fixture.Discord.Lookups.Clear();
        await SendAsync(client, HttpMethod.Post, "notices/read", null);
        await client.GetAsync(Url("pins"));
        Assert.Equal([(Admin, true), (Admin, false)], fixture.Discord.Lookups);
    }

    [Fact]
    public async Task OldAddressesLeadToTheSiteOnceSignedIn()
    {
        await using var fixture = await CreateAsync();
        string Location(HttpResponseMessage answer) => answer.Headers.Location!.ToString();
        var client = await fixture.SignInAsync(Member);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/app/servers/100")).StatusCode);
        Assert.Equal("/app", Location(await client.GetAsync("/")));
        Assert.Equal("/app/open?page=%2Fvotes%2F100%3Fa%3D1", Location(await client.GetAsync("/votes/100?a=1")));
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/votes/100/other")).StatusCode);
        var signedOut = await fixture.SignInAsync(null);
        Assert.Contains("/login?ReturnUrl=%2Fapp%2Fservers%2F100", Location(await signedOut.GetAsync("/app/servers/100")), StringComparison.Ordinal);
        Assert.Contains("/login?ReturnUrl=%2Fvotes%2F100", Location(await signedOut.GetAsync("/votes/100")), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("page.js", "gzip, deflate, br", "br", "file.br", "text/javascript")]
    [InlineData("page.js", "gzip", "gzip", "file.gz", "text/javascript")]
    [InlineData("page.js", "br;q=0, gzip", "gzip", "file.gz", "text/javascript")]
    [InlineData("page.js", null, null, "file", "text/javascript")]
    [InlineData("font.woff2", "br", null, "font", "font/woff2")]
    public async Task ScriptsAreSentCompressed(string file, string? accepts, string? encoding, string body, string type)
    {
        await using var fixture = await ApiFixture.CreateAsync();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/app/assets/" + file);
        if (accepts is not null)
            request.Headers.Add("Accept-Encoding", accepts);
        var answer = await (await fixture.SignInAsync(null)).SendAsync(request);
        Assert.Equal(HttpStatusCode.OK, answer.StatusCode);
        Assert.Equal(encoding, answer.Content.Headers.ContentEncoding.SingleOrDefault());
        Assert.Equal(type, answer.Content.Headers.ContentType?.MediaType);
        Assert.Equal(body, await answer.Content.ReadAsStringAsync());
        Assert.True(answer.Headers.CacheControl?.MaxAge > TimeSpan.FromDays(300));
    }

    [Fact]
    public void ThePageGetsTheLanguageAndTheme()
    {
        const string html = "<html lang=\"en\">";
        Assert.Equal("<html lang=\"uk\" data-theme=\"light\">", SitePages.Personalize(html, "uk", "light", null));
        Assert.Equal("<html lang=\"en\" data-theme=\"dark\" data-scheme=\"tokyo-night\">", SitePages.Personalize(html, "en", "dark", "tokyo-night"));
        Assert.Equal("<html lang=\"en\" data-theme=\"dark\">", SitePages.Personalize(html, "en", "dark", "\"><script>"));
        Assert.Equal("<html lang=\"en\">", SitePages.Personalize(html, "de", "\"><script>", "nord"));
    }

    [Fact]
    public async Task AnswersFollowTheRules()
    {
        await using var fixture = await CreateAsync();
        var organizer = Actor(Organizer);
        var group = (await fixture.Sender.Send(new CreateGroupCommand(organizer, "Raid", null, []))).Value.GroupId!.Value;
        await fixture.Sender.Send(new SetGroupOpenCommand(organizer, group, true));
        Assert.True((await fixture.Sender.Send(new RequestToJoinGroupCommand(Actor(Member), group))).IsSuccess);
        var poll = (await fixture.Sender.Send(new CreatePollCommand(organizer, null, "Pizza?", ["Yes", "No"], false, TimeSpan.FromHours(1), [], true, Guid.NewGuid()))).Value;
        var day = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(2);
        var created = await fixture.Sender.Send(new CreateEventCommand(Server, Organizer, Guid.NewGuid(), null, [Member], "Raid night", null, day, "19:00", "21:00",
            "Europe/Kyiv", "Europe/Kyiv", EventRecurrence.Once, [], null));
        Assert.True(created.IsSuccess, created.IsFailure ? created.Error.Description : "");

        var member = await fixture.SignInAsync(Member);
        var needs = await member.GetFromJsonAsync<JsonElement>(Url("home/needs"));
        Assert.Equal("Raid night", needs.GetProperty("invitations")[0].GetProperty("title").GetString());
        Assert.Equal("5", needs.GetProperty("invitations")[0].GetProperty("organizerId").GetString()); // ids are text
        Assert.Equal(1, needs.GetProperty("votes").GetArrayLength());
        // The page shows the answers of "will you buy" votes in the reader's language by this.
        Assert.Equal("choice", needs.GetProperty("votes")[0].GetProperty("purpose").GetString());

        // Only the organizer lets people in.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await SendAsync(member, HttpMethod.Put, $"groups/{group}/requests/{Member}", new { approve = true })).StatusCode);
        // Someone who wasn't invited can't answer.
        var admin = await fixture.SignInAsync(Admin);
        string answer = $"events/{created.Value.EventId}/dates/{day:yyyy-MM-dd}/answer";
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await SendAsync(admin, HttpMethod.Put, answer, new { going = true })).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await SendAsync(member, HttpMethod.Put, answer, new { going = true })).StatusCode);
        var voted = await SendAsync(member, HttpMethod.Put, $"votes/{poll}/answer", new { positions = List(1) });
        Assert.Equal(1, (await voted.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("options")[1].GetProperty("votes").GetInt32());
        Assert.Equal([poll], fixture.Discord.RefreshedPolls);
        needs = await member.GetFromJsonAsync<JsonElement>(Url("home/needs"));
        Assert.Equal(0, needs.GetProperty("invitations").GetArrayLength() + needs.GetProperty("votes").GetArrayLength());

        var owner = await fixture.SignInAsync(Organizer);
        Assert.Equal(1, (await owner.GetFromJsonAsync<JsonElement>(Url("navigation"))).GetProperty("groups").GetInt32());
        Assert.Equal(HttpStatusCode.NoContent, (await SendAsync(owner, HttpMethod.Put, $"groups/{group}/requests/{Member}", new { approve = true })).StatusCode);
        Assert.Equal(1, (await member.GetFromJsonAsync<JsonElement>(Url("home/groups"))).GetArrayLength());
        // Missing values are a bad request, never a "no".
        Assert.Equal(HttpStatusCode.BadRequest, (await SendAsync(member, HttpMethod.Put, answer, new { })).StatusCode);
    }

    [Fact]
    public async Task HomeLayoutsArePersonalWithAServerDefault()
    {
        await using var fixture = await CreateAsync();
        var member = await fixture.SignInAsync(Member);
        var admin = await fixture.SignInAsync(Admin);
        async Task<(string? First, string? Source)> ReadAsync(HttpClient client)
        {
            var layout = await client.GetFromJsonAsync<JsonElement>(Url("home/layout"));
            return (layout.GetProperty("order")[0].GetString(), layout.GetProperty("source").GetString());
        }
        Assert.Equal(("yours", "builtIn"), await ReadAsync(member));
        await SendAsync(admin, HttpMethod.Put, "home/layout/default", new { order = List("clips"), hidden = List("week") });
        Assert.Equal(("clips", "server"), await ReadAsync(member));
        async Task<bool> MovesAsync() => (await member.GetFromJsonAsync<JsonElement>(Url("home/layout"))).GetProperty("slidersMove").GetBoolean();
        Assert.True(await MovesAsync());
        await SendAsync(member, HttpMethod.Put, "home/layout", new { order = List("voice"), hidden = List("yours:coins", "free"), slidersMove = false });
        Assert.Equal(("voice", "member"), await ReadAsync(member));
        Assert.False(await MovesAsync());
        Assert.Equal(("clips", "server"), await ReadAsync(admin));
        await SendAsync(member, HttpMethod.Put, "home/layout", new { });
        Assert.Equal(("clips", "server"), await ReadAsync(member));
        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await SendAsync(member, HttpMethod.Put, "home/layout", new { order = List("yours:coins"), hidden = Array.Empty<string>() })).StatusCode);
    }

    [Fact]
    public async Task TheBarOfAPhoneIsEachMembersOwn()
    {
        await using var fixture = await CreateAsync();
        var (client, other) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Admin));
        async Task<string[]> ReadAsync(HttpClient of) => (await of.GetFromJsonAsync<string[]>(Url("bar")))!;
        Assert.Empty(await ReadAsync(client));
        await SendAsync(client, HttpMethod.Put, "bar", List("me/accounts", "groups", "groups"));
        Assert.Equal(["me/accounts", "groups"], await ReadAsync(client));
        Assert.Empty(await ReadAsync(other));
        foreach (var wrong in new[] { List("//evil.example"), List("a", "b", "c", "d", "e") })
            Assert.Equal(HttpStatusCode.UnprocessableEntity, (await SendAsync(client, HttpMethod.Put, "bar", wrong)).StatusCode);
        await SendAsync(client, HttpMethod.Put, "bar", Array.Empty<string>());
        Assert.Empty(await ReadAsync(client));
    }

    [Theory]
    [InlineData("/votes/100", true)]
    [InlineData("//evil.example", false)]
    [InlineData("https://evil.example", false)]
    [InlineData("/\\evil.example", false)]
    public async Task PinsStayOnThisSite(string path, bool allowed)
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        var response = await SendAsync(client, HttpMethod.Put, "pins", new[] { new { path, label = "Votes" } });
        Assert.Equal(allowed ? HttpStatusCode.OK : HttpStatusCode.UnprocessableEntity, response.StatusCode);
    }

    /// <summary>
    /// The TypeScript client is generated from src/HappyMix.Web/openapi.json. After changing the API, run this test with
    /// UPDATE_OPENAPI=1 and then "npm run api" there.
    /// </summary>
    [Fact]
    public async Task TheCommittedApiDescriptionIsCurrent()
    {
        await using var fixture = await CreateAsync();
        string current = (await (await fixture.SignInAsync(null)).GetStringAsync("/api/openapi/v1.json")).ReplaceLineEndings("\n").TrimEnd() + "\n";
        var folder = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(folder.FullName, "global.json")))
            folder = folder.Parent!;
        string file = Path.Combine(folder.FullName, "src", "HappyMix.Web", "openapi.json");
        if (Environment.GetEnvironmentVariable("UPDATE_OPENAPI") == "1")
            await File.WriteAllTextAsync(file, current);
        Assert.Equal((await File.ReadAllTextAsync(file)).ReplaceLineEndings("\n"), current);
    }

    [Theory]
    [InlineData("/", true)]
    [InlineData("/info", true)]
    [InlineData("/home/1", true)]
    [InlineData("/groups/1/0a1b2c3d-0000-4000-8000-000000000001", true)]
    [InlineData("/groups/1/0a1b2c3d-0000-4000-8000-000000000001/image", false)]
    [InlineData("/members/1/2", true)]
    [InlineData("/members/1/2/card", false)]
    [InlineData("/settings/1/members/2", true)]
    [InlineData("/settings/1/teams", false)]
    [InlineData("/links/1/approve/0a1b2c3d-0000-4000-8000-000000000001", true)]
    [InlineData("/links/1/unlink/2", true)]
    [InlineData("/inventory/1/2/items/cs2", true)]
    [InlineData("/game-features/1/cs2/utility", true)]
    [InlineData("/game-features/1/cs2/utility/maps/mirage/image", false)]
    [InlineData("/soundpad/1", true)]
    [InlineData("/soundpad/1/sounds/0a1b2c3d-0000-4000-8000-000000000001.ogg", false)]
    [InlineData("/games/1/steam/return", false)]
    [InlineData("/logs/1/export", false)]
    [InlineData("/live/1", false)]
    [InlineData("/login", false)]
    [InlineData("/app/servers/1", false)]
    [InlineData("/signin-discord", false)]
    public void OnlyOldPagesLeadOn(string path, bool page) => Assert.Equal(page, SitePages.IsOldPage(path));
}
