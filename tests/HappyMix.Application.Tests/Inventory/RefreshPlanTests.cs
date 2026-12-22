using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Inventory;
using HappyMix.Bot.Web;

namespace HappyMix.Application.Tests.Inventory;

public sealed class RefreshPlanTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 16, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void PricesWaitInTheRefreshOrderWithTheirReason()
    {
        InventoryItem Item(string name, bool marketable = true) => new("1", InventoryGame.Cs2, name, name, null, 1, marketable);
        var items = new[] { Item("Fresh"), Item("Old"), Item("New"), Item("Watched"), Item("Case", false) };
        var watches = new[] { new PriceWatch(Guid.NewGuid(), 5, 1, InventoryGame.Cs2, "Watched", 1m, Now, null) };
        var prices = new[]
        {
            new MarketPrice(InventoryGame.Cs2, "Fresh", 1m, Now.AddHours(-2)), new MarketPrice(InventoryGame.Cs2, "Old", 1m, Now.AddDays(-2)),
            new MarketPrice(InventoryGame.Cs2, "Watched", 1m, Now.AddHours(-2))
        };
        var queue = InventoryValuation.PriceQueue(items, watches, prices, Now);
        Assert.Equal([("Watched", PriceReason.Alert), ("New", PriceReason.New), ("Old", PriceReason.Old)], queue.Select(entry => (entry.MarketHashName, entry.Reason)));
        Assert.Equal(["Watched", "New"], InventoryValuation.DuePrices(items, watches, prices, Now, 2).Select(entry => entry.MarketHashName));

        Assert.Equal((0, 10), (QueuePage.Run(20, 20), QueuePage.MinutesTo(20, 20))); // the 20th of 20 a run: the next run
        Assert.Equal((1, 20), (QueuePage.Run(21, 20), QueuePage.MinutesTo(21, 20)));
    }

    [Fact]
    public void HomeLinksOnlyToTheTabsAGroupUses()
    {
        HomeGroup Group(bool watches, bool stats, bool games) => new(Guid.NewGuid(), "G", 3, null, [], null, null) { Watches = watches, HasStats = stats, HasGames = games };
        string[] Tabs(HomeGroup group) => HomePage.TabsOf(group).Select(tab => tab.Tab).ToArray();
        Assert.Equal(["overview", "events", "votes", "games", "availability"], Tabs(Group(false, false, false)));
        Assert.Equal(HomePage.GroupTabs.Select(tab => tab.Tab), Tabs(Group(true, true, true)));
    }

    [Fact]
    public void DeveloperPageShowsTheRealOpenDotaBudget() =>
        Assert.Equal(HappyMix.Infrastructure.Stats.GameStatsDirectory.FreeBackgroundCalls, HappyMix.Application.Stats.GameStatsLimits.OpenDotaBackgroundCalls);
}
