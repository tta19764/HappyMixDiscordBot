using HappyMix.Bot.Web;

namespace HappyMix.Application.Tests.Localization;

/// <summary>The side panel order saved per browser: reading the cookie, applying it and moving one link.</summary>
public sealed class SideNavOrderTests
{
    private static string[] Keys(IEnumerable<SideNavLink> links) => links.Select(link => link.Key).ToArray();

    [Fact]
    public void NoSavedOrderKeepsTheDefault()
    {
        Assert.Equal(Keys(SideNavOrder.Server), Keys(SideNavOrder.Apply(SideNavOrder.Server, [])));
        Assert.Empty(SideNavOrder.Parse(null));
        Assert.Empty(SideNavOrder.Parse(new string('a', 401)));
    }

    [Fact]
    public void TheSavedOrderWinsAndUnknownOrMissingLinksAreHandled()
    {
        var order = SideNavOrder.Parse("votes. groups.hacker.votes..logs.member-settings");
        Assert.Equal(["votes", "groups", "logs"], order); // unknown and removed links are dropped
        // Links not in the saved order keep their default slots; the saved ones fill the rest in their saved order.
        Assert.Equal(["home", "members", "availability", "events", "votes", "groups", "leaderboard", "coins", "soundpad"], Keys(SideNavOrder.Apply(SideNavOrder.Groups[0].Links, order)));
        Assert.Equal(["settings", "activity", "newcomers", "links", "logs", "dev"], Keys(SideNavOrder.Apply(SideNavOrder.Admin, order))); // only one of two saved: no change
    }

    [Fact]
    public void MovesStayWithinTheirGroup()
    {
        var moved = SideNavOrder.Move([], "groups", -1);
        Assert.Equal(["home", "members", "availability", "groups", "events", "votes", "leaderboard", "coins", "soundpad", "game-news", "game-features", "esports", "clips", "profile", "my-games", "inventory",
            "settings", "activity", "newcomers", "links", "logs", "dev"], moved);
        // The first link of a group can't go up, the last can't go into the next group.
        Assert.Equal(moved, SideNavOrder.Move(moved, "home", -1));
        Assert.Equal(moved, SideNavOrder.Move(moved, "soundpad", 1));
        Assert.Equal(moved, SideNavOrder.Move(moved, "inventory", 1));
        Assert.Equal(["activity", "settings", "newcomers", "links", "logs", "dev"], SideNavOrder.Move(moved, "settings", 1)[^6..]);
        Assert.Equal(moved, SideNavOrder.Move(moved, "nothing", 1));
    }
}
