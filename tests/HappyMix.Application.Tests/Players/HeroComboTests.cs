using System.Text.Json;
using Discord;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Stats;
using HappyMix.Bot.Services;
using HappyMix.Infrastructure.Stats;

namespace HappyMix.Application.Tests.Players;

public sealed class HeroComboTests
{
    /// <summary>Twenty heroes, four for each position; every pair wins half of its games unless told otherwise.</summary>
    private static HeroPairs Pairs(params (int One, int Other, int Games, int Wins)[] special)
    {
        var heroes = Enumerable.Range(1, 20).Select(id => new PairHero(id, "Hero " + id, null, Enumerable.Range(0, 5).Select(role => role == (id - 1) / 4 ? 1000 : 0).ToArray())).ToArray();
        var pairs = from one in heroes
                    from other in heroes
                    where one.HeroId < other.HeroId
                    let own = special.FirstOrDefault(item => item.One == one.HeroId && item.Other == other.HeroId)
                    select own.One > 0 ? new HeroPair(one.HeroId, other.HeroId, own.Games, own.Wins, 1000, 400, 300) : new HeroPair(one.HeroId, other.HeroId, 5000, 2500, 0, 0, 0);
        return new HeroPairs(DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch, heroes, pairs.ToArray());
    }

    private static ComboFilter Filter(int size, int[]? roles = null, int[]? heroes = null, ComboSort sort = ComboSort.Strength) => new(size, roles ?? [], heroes ?? [], MetaRank.All, sort);
    private static IReadOnlyList<HeroCombo> Find(HeroPairs pairs, ComboFilter filter) => HeroCombos.Find(pairs, filter).Combos;
    private static int[] Ids(HeroCombo combo) => combo.Heroes.Select(hero => hero.Hero.HeroId).ToArray();

    [Fact]
    public void AProvenPairIsAboveALuckyOne()
    {
        // 1 + 17 won 70 of 110 games, 1 + 18 won 57% of 8,000.
        var found = Find(Pairs((1, 17, 110, 70), (1, 18, 8000, 4560)), Filter(2));
        Assert.Equal([1, 18], Ids(found[0]));
        Assert.Equal((57, 8000), (found[0].WinRate, found[0].Games));
        Assert.InRange(found[0].Synergy, 3, 7);
        Assert.Equal(HeroCombos.Shown, found.Count);
    }

    [Fact]
    public void RolesAreFilledByHeroesWhoPlayThem()
    {
        var found = Find(Pairs(), Filter(2, roles: [3, 4]));
        Assert.Equal(16, found.Count);
        Assert.All(found, combo => Assert.Equal([3, 4], combo.Heroes.Select(hero => hero.Position)));
        // Two carries don't fit one team, and three heroes cover the wanted roles whoever the third is.
        Assert.DoesNotContain(Find(Pairs((1, 2, 5000, 4000)), Filter(2)), combo => Ids(combo) is [1, 2]);
        Assert.All(Find(Pairs(), Filter(3, roles: [1, 5])), combo => Assert.Equal((1, 5), (combo.Heroes[0].Position, combo.Heroes[^1].Position)));
    }

    [Fact]
    public void BiggerCombosAreMadeOfStrongPairs()
    {
        var pairs = Pairs((1, 5, 9000, 5130), (1, 9, 9000, 5130), (5, 9, 9000, 5130));
        var three = Find(pairs, Filter(3));
        Assert.Equal([1, 5, 9], Ids(three[0]));
        Assert.InRange(three[0].WinRate, 57, 70);
        Assert.Null(three[0].Pair);
        var five = Find(pairs, Filter(5));
        Assert.Equal([1, 2, 3, 4, 5], five[0].Heroes.Select(hero => hero.Position));
        Assert.Subset(Ids(five[0]).ToHashSet(), new HashSet<int> { 1, 5, 9 });
        // The list isn't one combo with another last hero each time.
        Assert.All(five.Skip(1), combo => Assert.True(Ids(combo).Intersect(Ids(five[0])).Count() < 4));
    }

    [Fact]
    public void ChosenHeroesAreInEveryCombo()
    {
        Assert.All(Find(Pairs(), Filter(4, heroes: [7, 20])), combo => Assert.Subset(Ids(combo).ToHashSet(), new HashSet<int> { 7, 20 }));
        // One position for both, a hero nobody knows, and heroes who never met.
        Assert.Empty(Find(Pairs(), Filter(3, heroes: [1, 2])));
        Assert.Empty(Find(Pairs(), Filter(2, heroes: [999])));
        Assert.Empty(Find(Pairs((1, 5, 20, 20)), Filter(2, heroes: [1, 5])));
    }

    [Fact]
    public void CombosThatLoseAreLeftOutUnlessAskedFor()
    {
        var pairs = Pairs((1, 17, 5000, 2400), (9, 13, 5000, 2600));
        Assert.All(Find(pairs, Filter(2, sort: ComboSort.Lane)), combo => Assert.Equal([9, 13], Ids(combo)));
        Assert.Equal(2, Find(pairs, Filter(2, sort: ComboSort.Lane) with { Losing = true }).Count);
        Assert.Empty(Find(pairs, Filter(2, heroes: [1, 17])));
    }

    [Fact]
    public void CombosNeedManyGamesUnlessTooFewHaveThem()
    {
        // The strongest pair has 700 games together, the others 5,000.
        var pairs = Pairs((1, 17, 700, 500));
        var (found, games) = HeroCombos.Find(pairs, Filter(2));
        Assert.Equal(1000, games);
        Assert.DoesNotContain(found, combo => Ids(combo) is [1, 17]);
        // Asked for by number, or when only these two are wanted.
        (found, games) = HeroCombos.Find(pairs, Filter(2) with { Games = 500 });
        Assert.Equal((500, 700), (games, found[0].Games));
        Assert.Single(HeroCombos.Find(pairs, Filter(2, heroes: [1, 17])).Combos);
        // A rank where everyone has few games still has a list, with as many as it can ask for.
        var few = pairs with { Pairs = pairs.Pairs.Select(pair => pair with { Games = 300, Wins = 160 }).ToArray() };
        (found, games) = HeroCombos.Find(few, Filter(3));
        Assert.Equal(250, games);
        Assert.NotEmpty(found);
        Assert.Empty(HeroCombos.Find(few, Filter(2) with { Games = 1000 }).Combos);
    }

    [Fact]
    public void WinRateAndGamesOrderByTheNumbersShown()
    {
        var pairs = Pairs((1, 17, 1100, 700), (1, 18, 90_000, 52_000));
        Assert.Equal([1, 17], Ids(Find(pairs, Filter(2, sort: ComboSort.WinRate))[0]));
        Assert.Equal([1, 18], Ids(Find(pairs, Filter(2, sort: ComboSort.Games))[0]));
        var three = Find(Pairs((1, 5, 9000, 4600), (1, 9, 8000, 4100), (5, 9, 7000, 3600)), Filter(3, sort: ComboSort.Games));
        Assert.Equal([1, 5, 9], Ids(three[0]));
        Assert.Equal(7000, three[0].Games);
    }

    [Fact]
    public void APostHasPicturesPositionsAndAllNumbers()
    {
        var plain = Pairs((1, 17, 8000, 4560));
        var pairs = plain with { Heroes = plain.Heroes.Select(hero => hero with { Image = $"https://pictures.test/{hero.HeroId}.png" }).ToArray() };
        var icons = new Dictionary<int, string> { [1] = "<:d2h1:1>", [17] = "<:d2h17:2>" };
        var roles = new Dictionary<int, string> { [1] = "<:d2p1:3>", [5] = "<:d2p5:4>" };
        string Post(int count, ComboFilter filter, string language = "en")
        {
            var (combos, games) = HeroCombos.Find(pairs, filter);
            var message = DiscordHeroComboPublisher.Message(new HeroComboPost(1, 2, 3, filter, pairs, combos.Take(count).ToArray(), games), language, icons, roles, "https://dash.test/combos");
            var parts = message.Components.SelectMany(part => part is ContainerComponent box ? box.Components : [part]).ToArray();
            var texts = parts.OfType<TextDisplayComponent>().Select(text => text.Content).ToArray();
            Assert.InRange(texts.Sum(text => text.Length), 1, 4000);
            Assert.InRange(parts.Length, 1, 39);
            var pictures = parts.OfType<MediaGalleryComponent>().ToArray();
            Assert.Equal(count is 3 ? 3 : 1, pictures.Length);
            Assert.All(pictures, gallery => Assert.Equal(filter.Size, gallery.Items.Count));
            Assert.DoesNotContain("App_", string.Concat(texts), StringComparison.Ordinal);
            return string.Join('\n', texts);
        }

        string list = Post(10, Filter(2));
        Assert.Contains("### 1. <:d2h1:1> Hero 1 + <:d2h17:2> Hero 17\n-# <:d2p1:3> 1 · Carry + <:d2p5:4> 5 · Hard support\n**57.0%**", list, StringComparison.Ordinal);
        Assert.Contains("won 4,560 of 8,000 games", list, StringComparison.Ordinal);
        Assert.Contains("40% won, 30% even, 30% lost", list, StringComparison.Ordinal);
        Assert.Contains("### 10. ", list, StringComparison.Ordinal);
        Assert.Contains("<@3>", list, StringComparison.Ordinal);
        Assert.Contains("### 3. ", Post(3, Filter(5)), StringComparison.Ordinal);
        string three = Post(1, Filter(3, heroes: [1, 17]));
        Assert.Contains("**57.0%** · 8,000", three, StringComparison.Ordinal);
        Assert.Contains("https://stratz.com/heroes/1", three, StringComparison.Ordinal);
        Assert.Contains("57,0%", Post(1, Filter(2), "uk"), StringComparison.Ordinal);
        Assert.All(Enumerable.Range(1, 5), position => Assert.True(HeroEmojis.PositionIcon(position).Length > 500));
        Assert.Equal((41, -5, null), (HeroEmojis.HeroId("d2h41"), HeroEmojis.HeroId("d2p5"), HeroEmojis.HeroId("d2x1")));
    }

    [Fact]
    public void LanesOrderOnlyPairsThatShareOne()
    {
        var found = Find(Pairs((1, 17, 5000, 2500), (9, 13, 5000, 2500)), Filter(2, sort: ComboSort.Lane));
        Assert.Equal(2, found.Count);
        Assert.All(found, combo => Assert.Equal(1000, combo.Pair!.Lanes));
    }

    [Fact]
    public void StratzIsAskedForWholeWeeksOfTheCurrentPatch()
    {
        var now = new DateTimeOffset(2026, 12, 24, 15, 0, 0, TimeSpan.Zero);
        var last = new DateTimeOffset(2026, 12, 17, 0, 0, 0, TimeSpan.Zero).ToUnixTimeSeconds();
        Assert.Equal([last, last - 7 * 86400], GameStatsDirectory.PairWeeks(now, now.AddDays(-60)));
        Assert.Equal([last], GameStatsDirectory.PairWeeks(now, now.AddDays(-12)));
        string query = GameStatsDirectory.StratzPairsQuery([41], [last], MetaRank.DivineImmortal);
        Assert.Contains($"matchUp(heroId: 41, week: {last}, bracketBasicIds: [DIVINE_IMMORTAL], take: 200) {{ with {{ heroId2 matchCount winCount }} }}", query, StringComparison.Ordinal);
        Assert.Contains("isWith: true) { heroId2 matchCount winCount stompWinCount lossCount stompLossCount }", query, StringComparison.Ordinal);
        Assert.DoesNotContain("bracket", GameStatsDirectory.StratzPairsQuery([41], [last], MetaRank.All), StringComparison.Ordinal);
        Assert.Contains("positionIds: [POSITION_5], bracketIds: [HERALD, GUARDIAN]", GameStatsDirectory.StratzRolesQuery(MetaRank.HeraldGuardian), StringComparison.Ordinal);
    }

    [Fact]
    public void PairsAreReadOnceFromBothHeroesAndWeeks()
    {
        using var answer = JsonDocument.Parse("""
            { "data": { "heroStats": {
              "g41_2970": [{ "with": [{ "heroId2": 74, "matchCount": 100, "winCount": 60 }] }], "g41_2969": [{ "with": [{ "heroId2": 74, "matchCount": 50, "winCount": 20 }] }],
              "g74_2970": [{ "with": [{ "heroId2": 41, "matchCount": 100, "winCount": 60 }, { "heroId2": 1, "matchCount": 7, "winCount": 3 }] }], "g74_2969": null,
              "l41_2970": [{ "heroId2": 74, "matchCount": 40, "winCount": 10, "stompWinCount": 5, "lossCount": 8, "stompLossCount": 2 }]
            } } }
            """);
        Assert.Equal([new HeroPair(1, 74, 7, 3, 0, 0, 0), new HeroPair(41, 74, 150, 80, 40, 15, 10)], GameStatsDirectory.ParseStratzPairs([answer.RootElement]));

        using var roles = JsonDocument.Parse("""{ "data": { "heroStats": { "p1": [{ "week": 2970, "heroId": 41, "matchCount": 9 }, { "week": 2960, "heroId": 41, "matchCount": 5 }], "p3": [{ "week": 1796256000, "heroId": 41, "matchCount": 4 }] } } }""");
        var hero = Assert.Single(GameStatsDirectory.ParseStratzRoles(roles.RootElement, new Dictionary<int, (string, string?)> { [41] = ("Faceless Void", null) }, [2970L * 7 * 86400]));
        Assert.Equal([9, 0, 4, 0, 0], hero.Roles);
    }
}
