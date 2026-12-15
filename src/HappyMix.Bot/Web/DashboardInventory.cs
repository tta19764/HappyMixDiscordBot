using System.Globalization;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Inventory;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>
/// Me → Inventory: what a member's CS2 and Dota 2 items are worth on the Steam Community Market, the value per day, price
/// alerts, and the server's board of members who share their value.
/// </summary>
public sealed record InventoryPage(ulong GuildId, string GuildName, bool CanConfigure, InventoryView View, MemberProfile Member,
    IReadOnlyList<(InventoryBoardEntry Entry, MemberProfile Profile)> Board, ulong Me, string Game, string Sort = "value")
{
    /// <summary>Text the item names must contain.</summary>
    public string? Search { get; init; }

    /// <summary>One of <see cref="InventoryValuation.Shows"/>.</summary>
    public string Show { get; init; } = "all";

    /// <summary>The lowest price of one item, in the shown currency.</summary>
    public decimal? Min { get; init; }

    public int Page { get; init; } = 1;

    /// <summary>Leave out items that can't be sold on the market.</summary>
    public bool HideUnsellable { get; init; }

    public const int PageSize = 50;

    /// <summary>Items that pass the filters, in the chosen order.</summary>
    public IReadOnlyList<ValuedItem> Matching => matching ??= InventoryValuation.Sort(InventoryValuation.Filter(View.Value.Items, ParseGame(Game), Search, Show,
        Min is { } min ? min / (InventoryValuation.Convert(1, Shown, View.Rates) ?? 1) : null, HideUnsellable), Sort).ToArray();

    private ValuedItem[]? matching;

    public int PageCount => Math.Max(1, (Matching.Count + PageSize - 1) / PageSize);

    public int CurrentPage => Math.Clamp(Page, 1, PageCount);

    public IEnumerable<ValuedItem> PageItems => Matching.Skip((CurrentPage - 1) * PageSize).Take(PageSize);

    public bool Filtered => Search is not null || Show != "all" || Min is not null || Game != "all" || HideUnsellable;

    public BannerModel? Banner { get; init; }

    public static readonly string[] GameFilters = ["all", "cs2", "dota2"];

    public string Url => View.IsOwner ? $"/inventory/{GuildId}" : $"/inventory/{GuildId}/{View.MemberId}";

    /// <summary>
    /// The item list with the current filters, changing only what's given; a new filter or order starts at page 1. The
    /// defaults are left out of the address.
    /// </summary>
    public string ItemsLink(string? game = null, string? sort = null, int? page = null)
    {
        var query = new List<string>();
        if ((game ?? Game) is var g && g != "all") query.Add("game=" + g);
        if ((sort ?? Sort) is var s && s != "value") query.Add("sort=" + s);
        if (Search is { } search) query.Add("q=" + Uri.EscapeDataString(search));
        if (Show != "all") query.Add("show=" + Show);
        if (Min is { } min) query.Add("min=" + min.ToString(CultureInfo.InvariantCulture));
        if (HideUnsellable) query.Add("hide=1");
        int target = page ?? (game is null && sort is null ? CurrentPage : 1);
        if (target > 1) query.Add("page=" + target.ToString(CultureInfo.InvariantCulture));
        return Url + (query.Count > 0 ? "?" + string.Join('&', query) : "") + "#inv-items";
    }

    public static readonly InventoryCurrency[] Currencies = [InventoryCurrency.Usd, InventoryCurrency.Eur, InventoryCurrency.Uah];

    /// <summary>The currency values are shown in: the viewer's, or US dollars until the first exchange rates came.</summary>
    public InventoryCurrency Shown => InventoryValuation.Convert(1, View.Currency, View.Rates) is null ? InventoryCurrency.Usd : View.Currency;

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

    public static string Slug(InventoryGame game) => game == InventoryGame.Cs2 ? "cs2" : "dota2";

    public static InventoryGame? ParseGame(string? slug) => slug switch { "cs2" => InventoryGame.Cs2, "dota2" => InventoryGame.Dota2, _ => null };

    /// <summary>Bar heights for the value chart: a "nice" axis top in dollars.</summary>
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
    public Task<IActionResult> Inventory(ulong guildId, string? game, string? sort, string? q, string? show, string? min, bool hide = false, int page = 1) =>
        InventoryPageAsync(guildId, null, game, sort, new ItemFilter(q, show, min, hide, page));

    [HttpGet("/inventory/{guildId}/{memberId}")]
    public Task<IActionResult> MemberInventory(ulong guildId, ulong memberId, string? game, string? sort, string? q, string? show, string? min,
        bool hide = false, int page = 1) => InventoryPageAsync(guildId, memberId, game, sort, new ItemFilter(q, show, min, hide, page));

    /// <summary>The item list's search, state filter, lowest price (as typed), "hide unsellable" and page, from the address.</summary>
    private sealed record ItemFilter(string? Search, string? Show, string? Min, bool Hide, int Page);

    private async Task<IActionResult> InventoryPageAsync(ulong guildId, ulong? memberId, string? game, string? sort, ItemFilter filter)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        var (profiles, _) = await memberDirectory.GetMembersAsync(guildId, cancel);
        ulong shown = memberId ?? member.Id;
        if (shown != member.Id && !profiles.ContainsKey(shown))
            return NotFound();
        var result = await sender.Send(new GetInventoryQuery(member.Id, shown), cancel);
        if (result.IsFailure)
            return InventoryDone(guildId, text["Inv_Hidden"].Value, null, true, "");
        var memberIds = profiles.Values.Where(profile => profile.InServer && !profile.IsBot).Select(profile => profile.Id).ToArray();
        var board = (await sender.Send(new GetInventoryBoardQuery(memberIds), cancel)).Value
            .Where(entry => profiles.ContainsKey(entry.UserId)).Select(entry => (entry, profiles[entry.UserId])).ToArray();
        var profileOf = profiles.TryGetValue(shown, out var found) ? found
            : new MemberProfile(shown, member.DisplayName, member.Username, member.GetDisplayAvatarUrl(), true, false);
        ViewData["NavGuildName"] = GuildName(guildId);
        return View("Inventory", new InventoryPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, result.Value, profileOf, board,
            member.Id, InventoryPage.GameFilters.Contains(game) ? game! : "all", InventoryValuation.Sorts.Contains(sort) ? sort! : "value")
        {
            Search = filter.Search?.Trim() is { Length: > 0 } search ? search[..Math.Min(search.Length, 100)] : null,
            Show = InventoryValuation.Shows.Contains(filter.Show) ? filter.Show! : "all",
            Min = InventoryValuation.ParsePrice(filter.Min) is { } min and > 0 ? min : null,
            Page = Math.Max(1, filter.Page),
            HideUnsellable = filter.Hide,
            Banner = TempData["MessageTitle"] is string title
                ? new BannerModel(TempData["MessageKind"] as string ?? "success", title, TempData["Message"] as string)
                : null
        });
    }

    [HttpPost("/inventory/{guildId}/share")]
    public async Task<IActionResult> ShareInventory(ulong guildId, bool share)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        await sender.Send(new SetInventorySharingCommand(member.Id, share), HttpContext.RequestAborted);
        return InventoryDone(guildId, text[share ? "Inv_Shared" : "Inv_Private"].Value, null, false, "");
    }

    [HttpPost("/inventory/{guildId}/currency")]
    public async Task<IActionResult> InventoryCurrency(ulong guildId, string? currency)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var picked = InventoryPage.Currencies.FirstOrDefault(item => InventoryPage.Code(item).Equals(currency, StringComparison.OrdinalIgnoreCase));
        await sender.Send(new SetInventoryCurrencyCommand(member.Id, picked), HttpContext.RequestAborted);
        string back = Request.Headers.Referer.ToString() is { Length: > 0 } referer && Uri.TryCreate(referer, UriKind.Absolute, out var url)
            && url.AbsolutePath.StartsWith($"/inventory/{guildId}", StringComparison.Ordinal) ? url.PathAndQuery : $"/inventory/{guildId}";
        return LocalRedirect(back);
    }

    [HttpPost("/inventory/{guildId}/watch")]
    public async Task<IActionResult> WatchPrice(ulong guildId, string? game, string? name, string? target)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (InventoryPage.ParseGame(game) is not { } picked)
            return InventoryDone(guildId, text["That_didn_t_work"].Value, text["Inv_WatchBadName"].Value, true, "#alerts");
        var result = await sender.Send(new AddPriceWatchCommand(member.Id, guildId, picked, name ?? "", target ?? ""), HttpContext.RequestAborted);
        return InventoryDone(guildId, result.IsSuccess ? text["Inv_WatchSaved"].Value : text["That_didn_t_work"].Value,
            result.IsFailure ? text.Message(result.Error.Description).Value : null, result.IsFailure);
    }

    [HttpPost("/inventory/{guildId}/watch/remove")]
    public async Task<IActionResult> RemovePriceWatch(ulong guildId, Guid id)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        await sender.Send(new RemovePriceWatchCommand(member.Id, id), HttpContext.RequestAborted);
        return InventoryDone(guildId, text["Inv_WatchRemoved"].Value, null, false);
    }

    private RedirectResult InventoryDone(ulong guildId, string title, string? body, bool failed, string anchor = "#alerts")
    {
        TempData["MessageTitle"] = title;
        TempData["Message"] = body;
        TempData["MessageKind"] = failed ? "error" : "success";
        return Redirect($"/inventory/{guildId}" + (failed ? "" : anchor));
    }
}
