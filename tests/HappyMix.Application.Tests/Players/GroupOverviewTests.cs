using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Bot.Interactions;

namespace HappyMix.Application.Tests.Players;

/// <summary>The group Overview's next event (who's going) and the Dota 2 line of <c>/stats</c>.</summary>
public sealed class GroupOverviewTests
{
    [Fact]
    public void StatsTextAddsFormRoleAndMmr()
    {
        var profile = new DotaProfile(1, "kai", 45, null, 10, 5, [])
        {
            Recent = new DotaRecent(20, 13, "WWWLWLLWWLWWLWLWWLWW", 3, 7, 5, 11, 500, 600, 8, 5, 12, 8, 10, 7),
            Roles = [new DotaRole("2", 21, 13), new DotaRole("3", 9, 4)]
        };
        Assert.Equal("last 20 ranked 13W 7L, 3 wins in a row · mostly pos 2 mid (70%) · ≈ +100 MMR", PlayerGamesModule.DotaMore(profile));
        Assert.Equal("", PlayerGamesModule.DotaMore(new DotaProfile(1, null, null, null, 0, 0, [])));
    }
}
