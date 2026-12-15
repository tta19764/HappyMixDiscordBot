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
    IReadOnlyList<(InventoryBoardEntry Entry, MemberProfile Profile)> Board, ulong Me, string Game)
{
    public BannerModel? Banner { get; init; }

    public const int ItemsShown = 60;
    public static readonly string[] GameFilters = ["all", "cs2", "dota2"];

    public string Url => View.IsOwner ? $"/inventory/{GuildId}" : $"/inventory/{GuildId}/{View.MemberId}";

    public IEnumerable<ValuedItem> Items => View.Value.Items.Where(item => Game switch
    {
        "cs2" => item.Game == InventoryGame.Cs2,
        "dota2" => item.Game == InventoryGame.Dota2,
        _ => true
    });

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
    public Task<IActionResult> Inventory(ulong guildId, string? game) => InventoryPageAsync(guildId, null, game);

    [HttpGet("/inventory/{guildId}/{memberId}")]
    public Task<IActionResult> MemberInventory(ulong guildId, ulong memberId, string? game) => InventoryPageAsync(guildId, memberId, game);

    private async Task<IActionResult> InventoryPageAsync(ulong guildId, ulong? memberId, string? game)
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
            member.Id, InventoryPage.GameFilters.Contains(game) ? game! : "all")
        {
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
