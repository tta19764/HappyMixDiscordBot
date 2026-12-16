using System.Globalization;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Inventory;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Primitives;

namespace HappyMix.Bot.Web;

/// <summary>
/// What an item list shows: the game (null for both), the order, the filters, the picked Steam tags and the page. It is
/// read from the address and written back into every link and form, so changing the page or the order keeps the rest.
/// </summary>
public sealed record ItemQuery
{
    public static readonly int[] PageSizes = [24, 48, 96];

    private static readonly IReadOnlyDictionary<string, IReadOnlySet<string>> NoTags = new Dictionary<string, IReadOnlySet<string>>();

    public InventoryGame? Game { get; init; }
    public string Sort { get; init; } = "value";
    public string? Search { get; init; }
    public string Show { get; init; } = "all";
    /// <summary>The lowest price of one item, in the shown currency.</summary>
    public decimal? Min { get; init; }
    public bool Hide { get; init; }
    public IReadOnlyDictionary<string, IReadOnlySet<string>> Tags { get; init; } = NoTags;
    public int Page { get; init; } = 1;
    public int PerPage { get; init; } = 48;

    public bool Filtered => Search is not null || Show != "all" || Min is not null || Hide || Tags.Count > 0;

    public int FilterCount => (Search is null ? 0 : 1) + (Show == "all" ? 0 : 1) + (Min is null ? 0 : 1) + (Hide ? 1 : 0) + Tags.Sum(pair => pair.Value.Count);

    /// <summary>The list state from an address's query (unknown values fall back to the defaults).</summary>
    public static ItemQuery Read(IEnumerable<KeyValuePair<string, StringValues>> query, InventoryGame? game)
    {
        var values = new Dictionary<string, StringValues>(StringComparer.OrdinalIgnoreCase);
        foreach (var (key, value) in query)
            values[key] = value;
        string? One(string key) => values.TryGetValue(key, out var value) && value.Count > 0 ? value[^1] : null;
        return new ItemQuery
        {
            Game = game,
            Sort = InventoryValuation.Sorts.Contains(One("sort")) ? One("sort")! : "value",
            Search = One("q")?.Trim() is { Length: > 0 } search ? search[..Math.Min(search.Length, 100)] : null,
            Show = InventoryValuation.Shows.Contains(One("show")) ? One("show")! : "all",
            Min = InventoryValuation.ParsePrice(One("min")) is { } min and > 0 ? min : null,
            Hide = One("hide") is "1" or "true" or "on",
            Tags = game is { } picked && values.TryGetValue("t", out var tags) ? ItemSearch.Parse(tags, picked) : NoTags,
            Page = int.TryParse(One("page"), NumberStyles.Integer, CultureInfo.InvariantCulture, out int page) ? Math.Max(1, page) : 1,
            PerPage = int.TryParse(One("per"), NumberStyles.Integer, CultureInfo.InvariantCulture, out int per) && PageSizes.Contains(per) ? per : 48
        };
    }

    /// <summary>The state as a query string without the "?"; the defaults are left out.</summary>
    public string ToQuery()
    {
        var parts = new List<string>();
        void Add(string key, string value) => parts.Add(key + "=" + Uri.EscapeDataString(value));
        if (Sort != "value") Add("sort", Sort);
        if (Search is { } search) Add("q", search);
        if (Show != "all") Add("show", Show);
        if (Min is { } min) Add("min", min.ToString(CultureInfo.InvariantCulture));
        if (Hide) Add("hide", "1");
        foreach (string tag in ItemSearch.Format(Tags)) Add("t", tag);
        if (PerPage != 48) Add("per", PerPage.ToString(CultureInfo.InvariantCulture));
        if (Page > 1) Add("page", Page.ToString(CultureInfo.InvariantCulture));
        return string.Join('&', parts);
    }
}

/// <summary>
/// One item list on the page (a member's items, or every known item for price alerts): the matching items in order, the
/// game's tag facets, the page, and links that change one thing and keep the rest.
/// </summary>
public sealed class ItemList
{
    public ItemList(ItemQuery query, IEnumerable<ValuedItem> items, ItemCatalog catalog, decimal usdPerShown, string path, string anchor)
    {
        Query = query;
        Catalog = catalog;
        Path = path;
        Anchor = anchor;
        var narrowed = InventoryValuation.Filter(items, query.Game, query.Search, query.Show, query.Min is { } min ? min * usdPerShown : null, query.Hide).ToArray();
        Facets = query.Game is { } game ? ItemSearch.Facets(narrowed, game, query.Tags, catalog) : [];
        Matching = InventoryValuation.Sort(ItemSearch.WithTags(narrowed, query.Tags), query.Sort).ToArray();
        PageCount = Math.Max(1, (Matching.Count + query.PerPage - 1) / query.PerPage);
        CurrentPage = Math.Clamp(query.Page, 1, PageCount);
    }

    public ItemQuery Query { get; }
    public ItemCatalog Catalog { get; }
    /// <summary>The list's address without a query, and the part of the page to scroll to.</summary>
    public string Path { get; }
    public string Anchor { get; }
    public IReadOnlyList<ValuedItem> Matching { get; }
    public IReadOnlyList<FacetGroup> Facets { get; }
    public int PageCount { get; }
    public int CurrentPage { get; }
    public int First => (CurrentPage - 1) * Query.PerPage + 1;
    public IReadOnlyList<ValuedItem> PageItems => Matching.Skip(First - 1).Take(Query.PerPage).ToArray();

    public string Link(ItemQuery query) => Path + (query.ToQuery() is { Length: > 0 } text ? "?" + text : "") + Anchor;

    /// <summary>The current list, on page <paramref name="page"/>.</summary>
    public string PageLink(int page) => Link(Query with { Page = page });

    public string SortLink(string sort) => Link(Query with { Sort = sort, Page = 1 });

    public string PerPageLink(int perPage) => Link(Query with { PerPage = perPage, Page = 1 });

    public string ToggleLink(string category, string value) => Link(Query with { Tags = ItemSearch.Toggle(Query.Tags, category, value), Page = 1 });

    public string WithoutSearch => Link(Query with { Search = null, Page = 1 });
    public string WithoutShow => Link(Query with { Show = "all", Page = 1 });
    public string WithoutMin => Link(Query with { Min = null, Page = 1 });
    public string WithoutHide => Link(Query with { Hide = false, Page = 1 });

    /// <summary>Back to no filters (the order and page size stay); the saved filters are forgotten too.</summary>
    public string ClearLink
    {
        get
        {
            string kept = (Query with { Search = null, Show = "all", Min = null, Hide = false, Tags = new Dictionary<string, IReadOnlySet<string>>(), Page = 1 }).ToQuery();
            return Path + "?clear=1" + (kept.Length > 0 ? "&" + kept : "") + Anchor;
        }
    }

    /// <summary>The page numbers to show: the first, the last and two either side of the current one; null is a gap.</summary>
    public IReadOnlyList<int?> Pages
    {
        get
        {
            var shown = new SortedSet<int> { 1, PageCount };
            for (int page = CurrentPage - 2; page <= CurrentPage + 2; page++)
                if (page >= 1 && page <= PageCount)
                    shown.Add(page);
            var list = new List<int?>();
            int last = 0;
            foreach (int page in shown)
            {
                if (page - last > 2)
                    list.Add(null);
                else if (page - last == 2)
                    list.Add(last + 1);
                list.Add(page);
                last = page;
            }
            return list;
        }
    }

    /// <summary>The picked tag values with their names, for the chips above the list.</summary>
    public IEnumerable<(string Category, string Value, string Label)> PickedTags => Query.Game is not { } game ? []
        : ItemSearch.FacetsOf(game).Where(Query.Tags.ContainsKey)
            .SelectMany(category => Query.Tags[category].Select(value => (category, value, Catalog.TagLabel(game, category, value))));
}

/// <summary>An item list as drawn on the page: inside the member's items, or as the price alert picker.</summary>
public sealed record ItemBrowserModel(InventoryPage Page, ItemList List, bool Picker);

/// <summary>
/// Me → Inventory: what a member's CS2 and Dota 2 items are worth on the Steam Community Market. The page is divided into
/// sections (overview, items, each game's item search, price alerts, accounts, the server board), each at its own address.
/// </summary>
/// <summary>
/// The Steam refresh queue as a page shows it: what is read and priced next, with a guess at when (one run every
/// <see cref="RunEvery"/>). Members see whose inventory only for their own; the developer page shows every name.
/// </summary>
public sealed record QueuePage(RefreshPlan Queue, bool MineOnly, IReadOnlyDictionary<ulong, string> Names, bool ShowOwners, ulong Me)
{
    public static readonly TimeSpan RunEvery = TimeSpan.FromMinutes(10);

    /// <summary>How many entries a page lists at most.</summary>
    public const int Shown = 200;

    /// <summary>The price queue with each entry's place (from 1), only the viewer's items when <see cref="MineOnly"/>.</summary>
    public IEnumerable<(int Place, QueuedPrice Entry)> Prices => Queue.Prices.Select((entry, index) => (Place: index + 1, Entry: entry))
        .Where(row => !MineOnly || Queue.Mine.Contains((row.Entry.Game, row.Entry.MarketHashName))).Take(Shown);

    /// <summary>The run (0 = the next one) that reaches a place in a queue taking <paramref name="perRun"/> a run.</summary>
    public static int Run(int place, int perRun) => (place - 1) / Math.Max(1, perRun);

    /// <summary>Minutes until the run that reaches a place, at most; the next run is within <see cref="RunEvery"/>.</summary>
    public static int MinutesTo(int place, int perRun) => (Run(place, perRun) + 1) * (int)RunEvery.TotalMinutes;

    public int MineCount => Queue.Prices.Count(entry => Queue.Mine.Contains((entry.Game, entry.MarketHashName)));
}

public sealed record InventoryPage(ulong GuildId, string GuildName, bool CanConfigure, InventoryView View, MemberProfile Member, ulong Me, string Section)
{
    public QueuePage? Queue { get; init; }

    public IReadOnlyList<(InventoryBoardEntry Entry, MemberProfile Profile)> Board { get; init; } = [];

    /// <summary>The item list of the item sections, or the item picker of the Price alerts section.</summary>
    public ItemList? Items { get; init; }

    public BannerModel? Banner { get; init; }

    public string Base => $"/inventory/{GuildId}";

    /// <summary>The shown member's part of the page: yours, or /inventory/{guild}/{member}.</summary>
    public string Url => View.IsOwner ? Base : $"{Base}/{View.MemberId}";

    /// <summary>The sections, as tabs: key, address, icon and title.</summary>
    public IReadOnlyList<(string Key, string Href, string Icon, string Title)> Tabs
    {
        get
        {
            var tabs = new List<(string, string, string, string)>
            {
                ("overview", Url, "overview", "Inv_TabOverview"),
                ("items", Url + "/items", "backpack", "Inv_TabItems"),
                ("dota-2", Url + "/items/dota-2", "shield", "Inv_TabDota"),
                ("cs2", Url + "/items/cs2", "bolt", "Inv_TabCs2")
            };
            if (View.IsOwner)
                tabs.Add(("alerts", Base + "/alerts", "bell", "Inv_AlertsTitle"));
            tabs.Add(("accounts", Url + "/accounts", "platform", "Inv_AccountsTitle"));
            tabs.Add(("board", Base + "/board", "podium", "Inv_BoardTitle"));
            tabs.Add(("queue", Base + "/queue", "refresh", "Inv_QueueTitle"));
            return tabs;
        }
    }

    public static readonly InventoryCurrency[] Currencies = [InventoryCurrency.Usd, InventoryCurrency.Eur, InventoryCurrency.Uah];

    /// <summary>The currency values are shown in: the viewer's, or US dollars until the first exchange rates came.</summary>
    public InventoryCurrency Shown => InventoryValuation.Convert(1, View.Currency, View.Rates) is null ? InventoryCurrency.Usd : View.Currency;

    /// <summary>US dollars in one unit of the shown currency.</summary>
    public decimal UsdPerShown => 1 / (InventoryValuation.Convert(1, Shown, View.Rates) is { } rate and > 0 ? rate : 1);

    /// <summary>A US dollar amount in the shown currency.</summary>
    public decimal C(decimal usd) => InventoryValuation.Convert(usd, Shown, View.Rates) ?? usd;

    public string Money(decimal usd) => Format(C(usd), Shown);

    /// <summary>"+$12.30" or "−€4.00".</summary>
    public string Delta(decimal usd) => (usd < 0 ? "−" : "+") + Format(Math.Abs(C(usd)), Shown);

    /// <summary>An amount already in the shown currency.</summary>
    public string Label(decimal amount) => Format(amount, Shown);

    public static string Symbol(InventoryCurrency currency) => currency switch { InventoryCurrency.Eur => "€", InventoryCurrency.Uah => "₴", _ => "$" };

    public static string Code(InventoryCurrency currency) => currency switch { InventoryCurrency.Eur => "EUR", InventoryCurrency.Uah => "UAH", _ => "USD" };

    /// <summary>"$1,234.56", "€1,234.56" or "1 234,56 ₴", with the page language's digit grouping.</summary>
    public static string Format(decimal amount, InventoryCurrency currency)
    {
        string number = amount.ToString("N2", CultureInfo.CurrentCulture);
        return currency == InventoryCurrency.Uah ? number + " ₴" : Symbol(currency) + number;
    }

    public static string GameName(InventoryGame game) => game == InventoryGame.Cs2 ? "CS2" : "Dota 2";

    /// <summary>The game in form values ("cs2", "dota2").</summary>
    public static string Slug(InventoryGame game) => game == InventoryGame.Cs2 ? "cs2" : "dota2";

    /// <summary>The game in addresses, as on the game feature pages ("cs2", "dota-2").</summary>
    public static string Key(InventoryGame game) => game == InventoryGame.Cs2 ? "cs2" : "dota-2";

    public static InventoryGame? ParseGame(string? slug) => slug switch { "cs2" => InventoryGame.Cs2, "dota2" or "dota-2" => InventoryGame.Dota2, _ => null };

    /// <summary>Bar heights for the value chart: a "nice" axis top in the shown currency.</summary>
    public decimal ChartTop
    {
        get
        {
            decimal max = View.History.Count == 0 ? 0 : View.History.Max(day => C(day.Total));
            if (max <= 0)
                return 1;
            double magnitude = Math.Pow(10, Math.Floor(Math.Log10((double)max)));
            foreach (double step in new[] { 1, 2, 2.5, 5, 10 })
                if (step * magnitude >= (double)max)
                    return (decimal)(step * magnitude);
            return max;
        }
    }
}

public sealed partial class DashboardController
{
    [HttpGet("/inventory/{guildId}")]
    public Task<IActionResult> Inventory(ulong guildId) => InventorySectionAsync(guildId, null, "overview", null);

    [HttpGet("/inventory/{guildId}/{memberId:long}")]
    public Task<IActionResult> MemberInventory(ulong guildId, ulong memberId) => InventorySectionAsync(guildId, memberId, "overview", null);

    [HttpGet("/inventory/{guildId}/items/{game?}")]
    public Task<IActionResult> InventoryItems(ulong guildId, string? game) => InventorySectionAsync(guildId, null, "items", game);

    [HttpGet("/inventory/{guildId}/{memberId:long}/items/{game?}")]
    public Task<IActionResult> MemberInventoryItems(ulong guildId, ulong memberId, string? game) => InventorySectionAsync(guildId, memberId, "items", game);

    [HttpGet("/inventory/{guildId}/accounts")]
    public Task<IActionResult> InventoryAccounts(ulong guildId) => InventorySectionAsync(guildId, null, "accounts", null);

    [HttpGet("/inventory/{guildId}/{memberId:long}/accounts")]
    public Task<IActionResult> MemberInventoryAccounts(ulong guildId, ulong memberId) => InventorySectionAsync(guildId, memberId, "accounts", null);

    [HttpGet("/inventory/{guildId}/alerts/{game?}")]
    public Task<IActionResult> InventoryAlerts(ulong guildId, string? game) => InventorySectionAsync(guildId, null, "alerts", game ?? "cs2");

    [HttpGet("/inventory/{guildId}/queue")]
    public Task<IActionResult> InventoryQueue(ulong guildId) => InventorySectionAsync(guildId, null, "queue", null);

    [HttpGet("/inventory/{guildId}/board")]
    public Task<IActionResult> InventoryBoard(ulong guildId) => InventorySectionAsync(guildId, null, "board", null);

    /// <summary>The page language's code for item and tag names.</summary>
    private static string ItemLanguage() => CultureInfo.CurrentUICulture.TwoLetterISOLanguageName is "uk" or "ru" ? CultureInfo.CurrentUICulture.TwoLetterISOLanguageName : "en";

    private async Task<IActionResult> InventorySectionAsync(ulong guildId, ulong? memberId, string section, string? gameKey)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        InventoryGame? game = null;
        if (gameKey is not null && (game = InventoryPage.ParseGame(gameKey)) is null)
            return NotFound();
        if (memberId == member.Id)
            return Redirect($"/inventory/{guildId}" + (section == "overview" ? "" : "/" + section + (gameKey is null ? "" : "/" + gameKey)) + Request.QueryString);
        var cancel = HttpContext.RequestAborted;
        var (profiles, _) = await memberDirectory.GetMembersAsync(guildId, cancel);
        ulong shown = memberId ?? member.Id;
        if (shown != member.Id && !profiles.ContainsKey(shown))
            return NotFound();
        string language = ItemLanguage();
        var result = await sender.Send(new GetInventoryQuery(member.Id, shown, language), cancel);
        if (result.IsFailure)
            return InventoryDone(guildId, text["Inv_Hidden"].Value, null, true, null);
        var view = result.Value;
        var profileOf = profiles.TryGetValue(shown, out var found) ? found
            : new MemberProfile(shown, member.DisplayName, member.Username, member.GetDisplayAvatarUrl(), true, false);
        ViewData["NavGuildName"] = GuildName(guildId);
        var page = new InventoryPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, view, profileOf, member.Id,
            section == "items" && game is { } picked ? InventoryPage.Key(picked) : section)
        {
            Banner = TempData["MessageTitle"] is string title
                ? new BannerModel(TempData["MessageKind"] as string ?? "success", title, TempData["Message"] as string)
                : null
        };
        switch (section)
        {
            case "overview" or "board":
                var memberIds = profiles.Values.Where(profile => profile.InServer && !profile.IsBot).Select(profile => profile.Id).ToArray();
                var board = (await sender.Send(new GetInventoryBoardQuery(memberIds), cancel)).Value
                    .Where(entry => profiles.ContainsKey(entry.UserId)).Select(entry => (entry, profiles[entry.UserId])).ToArray();
                page = page with { Board = board };
                break;
            case "items":
                string path = page.Url + "/items" + (gameKey is null ? "" : "/" + gameKey);
                page = page with
                {
                    Items = new ItemList(ListQuery($"items-{gameKey ?? "all"}", game, guildId), view.Value.Items, view.Catalog, page.UsdPerShown, path, "#items")
                };
                break;
            case "queue":
                page = page with
                {
                    Queue = new QueuePage((await sender.Send(new GetRefreshPlanQuery(member.Id, language), cancel)).Value,
                        Request.Query["mine"] == "1", profiles.ToDictionary(pair => pair.Key, pair => pair.Value.DisplayName), false, member.Id)
                };
                break;
            case "alerts":
                if (!view.IsOwner)
                    return NotFound();
                var picker = (await sender.Send(new GetItemPickerQuery(language), cancel)).Value;
                page = page with
                {
                    Items = new ItemList(ListQuery($"pick-{gameKey}", game, guildId) with { Show = "all", Hide = true }, picker.Items, picker.Catalog, page.UsdPerShown,
                        $"/inventory/{guildId}/alerts/{gameKey}", "#pick")
                };
                break;
        }
        return View("Inventory", page);
    }

    /// <summary>
    /// A list's state: from the address, or — when the address has none — the one saved last time in a cookie, so a
    /// member comes back to the same filters, order and page. "clear=1" forgets it.
    /// </summary>
    private ItemQuery ListQuery(string list, InventoryGame? game, ulong guildId)
    {
        string cookie = "hm-inv-" + list;
        var query = Request.Query;
        var options = new CookieOptions
        {
            HttpOnly = true, IsEssential = true, SameSite = SameSiteMode.Lax, Secure = Request.IsHttps, Path = $"/inventory/{guildId}",
            MaxAge = TimeSpan.FromDays(60)
        };
        if (query.ContainsKey("clear"))
        {
            var cleared = ItemQuery.Read(query.Where(pair => pair.Key != "clear"), game);
            if (cleared.ToQuery() is { Length: > 0 } kept)
                Response.Cookies.Append(cookie, kept, options);
            else
                Response.Cookies.Delete(cookie, options);
            return cleared;
        }
        if (query.Count == 0 && Request.Cookies.TryGetValue(cookie, out string? saved) && saved.Length <= 2000)
            return ItemQuery.Read(QueryHelpers.ParseQuery(saved), game);
        var read = ItemQuery.Read(query, game);
        string text = read.ToQuery();
        if (text.Length == 0)
            Response.Cookies.Delete(cookie, options);
        else if (text.Length <= 2000)
            Response.Cookies.Append(cookie, text, options);
        return read;
    }

    [HttpPost("/inventory/{guildId}/share")]
    public async Task<IActionResult> ShareInventory(ulong guildId, bool share, string? back)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        await sender.Send(new SetInventorySharingCommand(member.Id, share), HttpContext.RequestAborted);
        return InventoryDone(guildId, text[share ? "Inv_Shared" : "Inv_Private"].Value, null, false, back);
    }

    [HttpPost("/inventory/{guildId}/currency")]
    public async Task<IActionResult> InventoryCurrency(ulong guildId, string? currency, string? back)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var picked = InventoryPage.Currencies.FirstOrDefault(item => InventoryPage.Code(item).Equals(currency, StringComparison.OrdinalIgnoreCase));
        await sender.Send(new SetInventoryCurrencyCommand(member.Id, picked), HttpContext.RequestAborted);
        return LocalRedirect(InventoryBack(guildId, back));
    }

    [HttpPost("/inventory/{guildId}/watch")]
    public async Task<IActionResult> WatchPrice(ulong guildId, string? game, string? name, string? target, string? back)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (InventoryPage.ParseGame(game) is not { } picked)
            return InventoryDone(guildId, text["That_didn_t_work"].Value, text["Inv_WatchBadName"].Value, true, back);
        var result = await sender.Send(new AddPriceWatchCommand(member.Id, guildId, picked, name ?? "", target ?? ""), HttpContext.RequestAborted);
        return InventoryDone(guildId, result.IsSuccess ? text["Inv_WatchSaved"].Value : text["That_didn_t_work"].Value,
            result.IsFailure ? text.Message(result.Error.Description).Value : null, result.IsFailure, back);
    }

    [HttpPost("/inventory/{guildId}/watch/remove")]
    public async Task<IActionResult> RemovePriceWatch(ulong guildId, Guid id, string? back)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        await sender.Send(new RemovePriceWatchCommand(member.Id, id), HttpContext.RequestAborted);
        return InventoryDone(guildId, text["Inv_WatchRemoved"].Value, null, false, back);
    }

    /// <summary>Where a form goes back to: the page it was sent from, when that's part of this server's inventory page.</summary>
    private static string InventoryBack(ulong guildId, string? back) =>
        back is { Length: > 0 and < 2000 } && back.StartsWith($"/inventory/{guildId}", StringComparison.Ordinal)
            && back.IndexOfAny(['\\', '\r', '\n']) < 0 ? back : $"/inventory/{guildId}";

    /// <summary>Back to the page the form was on, with a message shown at its top.</summary>
    private RedirectResult InventoryDone(ulong guildId, string title, string? body, bool failed, string? back)
    {
        TempData["MessageTitle"] = title;
        TempData["Message"] = body;
        TempData["MessageKind"] = failed ? "error" : "success";
        return Redirect(InventoryBack(guildId, back));
    }
}
