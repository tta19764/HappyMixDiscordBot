using System.Text.Json;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Stats;
using HappyMix.Bot.Services;
using HappyMix.Infrastructure.Stats;

namespace HappyMix.Application.Tests.Players;

public sealed class FaceitTests
{
    private static readonly DateOnly Today = new(2026, 12, 25);

    private static Cs2Profile Player(string id, int elo, double winRate, params Cs2Map[] maps) => new(id, id, 8, elo, 300, winRate, 1, 45, maps);

    [Fact]
    public void EloIsKeptByDayAndComparedWithEarlierDays()
    {
        var card = Faceit.WithEloHistory(Player("a", 1500, 50), null, Today.AddDays(-10));
        Assert.Null(Faceit.EloChange(card, Today.AddDays(-10), 7));
        card = Faceit.WithEloHistory(Player("a", 1550, 50), card, Today.AddDays(-7));
        card = Faceit.WithEloHistory(Player("a", 1540, 50), card, Today);
        card = Faceit.WithEloHistory(Player("a", 1580, 50), card, Today); // The latest of the day wins.
        Assert.Equal([1500, 1550, 1580], card.EloHistory.Select(point => point.Elo));
        // From the day a week ago, and from the first day when there aren't 30.
        Assert.Equal((30, 80), (Faceit.EloChange(card, Today, 7), Faceit.EloChange(card, Today, 30)));
        // It survives being saved, old days go, and another account starts anew.
        var saved = JsonSerializer.Deserialize<Cs2Profile>(JsonSerializer.Serialize(card, GameStats.Json), GameStats.Json)!;
        Assert.Equal(card.EloHistory, saved.EloHistory);
        Assert.Equal(2, Faceit.WithEloHistory(Player("a", 1600, 50), saved, Today.AddDays(Faceit.HistoryDays - 5)).EloHistory.Count);
        Assert.Single(Faceit.WithEloHistory(Player("b", 1600, 50), saved, Today).EloHistory);
        // Days without a rank, once saved as 0, say nothing about how the Elo changed.
        var before = Player("a", 1500, 50) with { EloHistory = [new EloPoint(Today.AddDays(-3), 0)] };
        Assert.Equal([1600], Faceit.WithEloHistory(Player("a", 1600, 50), before, Today).EloHistory.Select(point => point.Elo));
    }

    [Fact]
    public void MapsAreRatedByEveryoneAndFewGamesCountLess()
    {
        var pool = Faceit.Maps(["de_mirage", "Nuke", "Dust2", "de_cache", "mirage"]);
        Assert.Equal(["Mirage", "Nuke", "Dust II", "Cache"], pool.Select(map => map.Name));
        var maps = Faceit.Rate([Player("a", 1500, 50, new Cs2Map("Mirage", 200, 60), new Cs2Map("Nuke", 2, 100)), Player("b", 1700, 50, new Cs2Map("Mirage", 80, 55), new Cs2Map("de_dust2", 100, 40))], pool);
        // Two won games on Nuke don't beat hundreds on Mirage, and a map someone keeps losing is below one nobody plays.
        Assert.Equal(["mirage", "nuke", "cache", "dust2"], maps.Select(map => map.Id));
        Assert.Equal((280, 45), (maps[0].Games, maps[2].Rating));
        Assert.Equal((60 * 200 + 45 * 20) / 220.0 / 2 + (55 * 80 + 45 * 20) / 100.0 / 2, maps[0].Rating, 6);
        Assert.Equal((0, null), (maps[2].Players[0].Games, maps[2].Players[0].WinRate));
        Assert.Equal((2, 0), (Faceit.Marked(maps), Faceit.Marked(Faceit.Rate([Player("c", 1000, 50)], pool))));
        Assert.Empty(Faceit.Rate([], pool));
    }

    [Fact]
    public void OnlyAMatchOfNowTeachesTheMapPool()
    {
        var changed = Faceit.Maps(["de_cbble", "de_anubis", "de_dust2", "de_inferno", "de_mirage", "de_nuke", "de_ancient"]);
        Assert.True(Faceit.IsNewPool("VOTING", changed));
        Assert.False(Faceit.IsNewPool("FINISHED", changed));
        Assert.False(Faceit.IsNewPool("VOTING", Faceit.StartPool.Take(5).ToArray()));
        Assert.False(Faceit.IsNewPool("VOTING", Faceit.Maps(["aim_a", "aim_b", "aim_c", "aim_d", "aim_e", "de_mirage", "de_nuke"])));
    }

    [Theory]
    [InlineData("https://www.faceit.com/en/cs2/room/1-0a1b2c3d-1111-2222-3333-444455556666", "1-0a1b2c3d-1111-2222-3333-444455556666")]
    [InlineData("https://www.faceit.com/uk/cs2/room/1-0A1B2C3D-1111-2222-3333-444455556666/scoreboard", "1-0a1b2c3d-1111-2222-3333-444455556666")]
    [InlineData(" 1-0a1b2c3d-1111-2222-3333-444455556666 ", "1-0a1b2c3d-1111-2222-3333-444455556666")]
    [InlineData("https://www.faceit.com/en/players/someone", null)]
    [InlineData("", null)]
    public void MatchLinksGiveTheMatch(string link, string? expected) => Assert.Equal(expected, Faceit.MatchIdOf(link));

    [Fact]
    public void ARoomIsReadBeforeAndAfterTheVote()
    {
        static FaceitRoom Read(string json)
        {
            using var document = JsonDocument.Parse(json);
            return GameStatsDirectory.ParseFaceitRoom("1-x", document.RootElement);
        }
        const string Teams = """ "teams":{"faction1":{"name":"team_a","roster":[{"player_id":"p1","nickname":"one","game_skill_level":7},{"nickname":"without id"}]},"faction2":{"name":"team_b","roster":[]}} """;
        var voting = Read("{" + Teams + """, "status":"VOTING","voting":{"map":{"entities":[{"class_name":"de_mirage","name":"Mirage"},{"name":"Nuke"}]}}}""");
        Assert.Equal(("VOTING", null), (voting.Status, voting.Map));
        Assert.Equal(["de_mirage", "Nuke"], voting.Pool);
        Assert.Equal(["team_a", "team_b"], voting.Sides.Select(side => side.Name));
        Assert.Equal(new FaceitRosterPlayer("p1", "one", 7), Assert.Single(voting.Sides[0].Players));
        Assert.Equal("de_nuke", Read("{" + Teams + """, "status":"FINISHED","voting":{"map":{"pick":["de_nuke"]}}}""").Map);
        // Nothing is certain about an answer FACEIT doesn't document.
        Assert.Empty(Read("""{"voting":null,"teams":[]}""").Sides);
        Assert.Empty(Read("""{"voting":{"map":[]},"status":"READY"}""").Pool);
    }

    [Theory]
    [InlineData("en", "Pick")]
    [InlineData("uk", "Брати")]
    [InlineData("ru", "Брать")]
    public void ThePostHasTheTeamAndEveryMap(string language, string pick)
    {
        var team = new[] { Player("a", 1500, 50, new Cs2Map("Mirage", 200, 60)), Player("b", 1700, 50, new Cs2Map("Nuke", 100, 40)) };
        var maps = Faceit.Rate(team, Faceit.StartPool);
        var message = DiscordFaceitPublisher.Message(new FaceitMapsPost(1, 2, 3, team.Select((card, index) => new FaceitMember((ulong)index + 10, card, default)).ToArray(), maps), language, new Dictionary<string, string> { ["faceit-8"] = "<:rank_faceit_8:9>" }, "https://dash.test/faceit");
        string text = string.Join('\n', message.Components.OfType<Discord.ContainerComponent>().Single().Components.OfType<Discord.TextDisplayComponent>().Select(part => part.Content));
        Assert.Contains($"{pick} · **Mirage** · ≈ ", text, StringComparison.Ordinal);
        Assert.Contains("<@10> 60% (200) · <@11>", text, StringComparison.Ordinal);
        Assert.All(maps, map => Assert.Contains($"**{map.Name}**", text, StringComparison.Ordinal));
        Assert.EndsWith("FACEIT", text, StringComparison.Ordinal);
        Assert.DoesNotContain("App_", text, StringComparison.Ordinal);
        Assert.InRange(text.Length, 1, 4000);
        Assert.DoesNotContain("FACEIT 9", text, StringComparison.Ordinal);
        var ofSeason = DiscordFaceitPublisher.Message(new FaceitMapsPost(1, 2, 3, team.Select((card, index) => new FaceitMember((ulong)index + 10, card, default)).ToArray(), maps, 9), language, new Dictionary<string, string>(), null);
        Assert.Matches("(FACEIT season|Сезон FACEIT) 9", string.Join('\n', ofSeason.Components.OfType<Discord.ContainerComponent>().Single().Components.OfType<Discord.TextDisplayComponent>().Select(part => part.Content)));
    }
}
