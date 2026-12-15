using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Guilds;
using HappyMix.Application.Players;
using HappyMix.Application.Stats;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Infrastructure.Stats;
using MediatR;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Players;

/// <summary>League of Legends: Riot IDs, reading Riot API answers, the card numbers, linking accounts and group stats.</summary>
public sealed class LolStatsTests
{
    private const ulong Guild = 1, Kai = 10, Mira = 20, Taro = 30;
    private static readonly DateTimeOffset Now = new(2026, 12, 14, 12, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData("Faker#KR1", "Faker", "KR1")]
    [InlineData("  Hide on bush #KR1 ", "Hide on bush", "KR1")]
    [InlineData("https://www.op.gg/summoners/euw/Mix%20Master-EUW", "Mix Master", "EUW")]
    public void RiotIdsAreRead(string input, string name, string tag) =>
        Assert.Equal((name, tag), LolStats.ParseRiotId(input));

    [Theory]
    [InlineData("")]
    [InlineData("Faker")]
    [InlineData("Fa#KR1")]
    [InlineData("Faker#K")]
    [InlineData("Faker#KR1234")]
    [InlineData("Faker#K-1")]
    public void OtherTextIsNoRiotId(string input) => Assert.Null(LolStats.ParseRiotId(input));

    [Fact]
    public void RegionsAreFoundByCodeOrName()
    {
        Assert.Equal("euw1", LolStats.Region("EUW")!.Code);
        Assert.Equal("europe", LolStats.Region("euw1")!.Cluster);
        Assert.Equal("sea", LolStats.Region("oc1")!.Cluster);
        Assert.Equal("asia", LolStats.Region("OCE")!.AccountCluster);
        Assert.Null(LolStats.Region("mars"));
    }

    [Fact]
    public void LeagueOfLegendsIsFoundByIgdbIdOrName()
    {
        var group = Guid.NewGuid();
        Assert.Equal([StatsGame.Lol], GameStats.GamesOf([new GroupGame(Guid.NewGuid(), group, "LoL", GroupGame.IgdbProvider, "115")]));
        Assert.Equal([StatsGame.Dota2, StatsGame.Lol], GameStats.GamesOf(
        [
            new GroupGame(Guid.NewGuid(), group, " league of legends "), new GroupGame(Guid.NewGuid(), group, "Dota 2", GroupGame.SteamProvider, "570")
        ]));
        Assert.Empty(GameStats.GamesOf([new GroupGame(Guid.NewGuid(), group, "Legends of Runeterra", GroupGame.IgdbProvider, "26758")]));
    }

    [Fact]
    public void MatchAnswersBecomeTheirLine()
    {
        var champions = RiotJson.Champions("""
            {"data":{"MonkeyKing":{"id":"MonkeyKing","key":"62","name":"Wukong"},"Ahri":{"id":"Ahri","key":"103","name":"Ahri"}}}
            """);
        const string json = """
            {"metadata":{"matchId":"EUW1_7001"},
             "info":{"gameStartTimestamp":1765000000000,"gameEndTimestamp":1765001800000,"gameDuration":1800,"queueId":420,
              "participants":[
               {"puuid":"other","riotIdGameName":"Rival","riotIdTagline":"EUW","championId":103,"championName":"Ahri","win":false,"teamId":200,
                "kills":1,"deaths":5,"assists":2,"item0":3089},
               {"puuid":"me","championId":62,"championName":"MonkeyKing","win":true,"teamId":100,"kills":7,"deaths":2,"assists":9,
                "totalMinionsKilled":150,"neutralMinionsKilled":12,"visionScore":21,"goldEarned":12345,"totalDamageDealtToChampions":23456,
                "teamPosition":"TOP","item0":3071,"item1":0,"item2":3047,"item3":3053,"item4":0,"item5":0,"item6":3364}]}}
            """;
        var line = RiotJson.Match(json, "me", champions)!;

        Assert.Equal("EUW1_7001", line.MatchId);
        Assert.Equal("Wukong", line.Champion);
        Assert.Equal("MonkeyKing", line.ChampionKey);
        Assert.True(line.Won);
        Assert.Equal((7, 2, 9), (line.Kills, line.Deaths, line.Assists));
        Assert.Equal(162, line.Cs);
        Assert.Equal(21, line.Vision);
        Assert.Equal([3071, 0, 3047, 3053, 0, 0, 3364], line.Items);
        Assert.Equal(1800, line.DurationSeconds);
        Assert.Equal(420, line.QueueId);
        Assert.Equal("TOP", line.Position);
        Assert.Equal(100, line.Team);
        Assert.Equal(DateTimeOffset.FromUnixTimeMilliseconds(1765000000000), line.StartedAt);
        Assert.Null(RiotJson.Match(json, "nobody", champions));

        // Every player is kept, blue side first, with their Riot ID; the saved card keeps them too.
        Assert.Equal([("me", "", 100, true), ("other", "Rival#EUW", 200, false)], line.Players.Select(player => (player.Puuid, player.RiotId, player.Team, player.Won)));
        Assert.Equal(("Ahri", 3089), (line.Players[1].Champion, line.Players[1].Items[0]));
        Assert.Equal(line.Players[0], line.Players[0] with { Champion = "Wukong", Cs = 162, Gold = 12345, Damage = 23456, Position = "TOP" });
        var saved = System.Text.Json.JsonSerializer.Deserialize<LolProfile>(
            System.Text.Json.JsonSerializer.Serialize(Profile("me", line), GameStats.Json), GameStats.Json)!;
        Assert.Equal(["me", "other"], saved.Matches[0].Players.Select(player => player.Puuid));
        Assert.Equal(100, saved.Matches[0].Team);
    }

    [Fact]
    public void AramPlayersPlayedAramInTheirLastTenMatches()
    {
        LolMatch Game(int hoursAgo, int queue) => Match("m" + hoursAgo, hoursAgo, true, "Lux", 1, 1, 1) with { QueueId = queue };
        var oneAram = Enumerable.Range(0, 10).Select(hours => Game(hours, hours == 9 ? LolStats.AramQueue : 420)).ToArray();
        var aramTooLongAgo = Enumerable.Range(0, 11).Select(hours => Game(hours, hours == 10 ? LolStats.AramQueue : 420)).ToArray();
        var mostlyAram = Enumerable.Range(0, 12).Select(hours => Game(hours, hours < 7 ? LolStats.AramQueue : 440)).ToArray();

        Assert.Equal((1, true), (LolStats.AramGames(oneAram), LolStats.IsAramPlayer(oneAram)));
        Assert.Equal((0, false), (LolStats.AramGames(aramTooLongAgo), LolStats.IsAramPlayer(aramTooLongAgo)));
        Assert.Equal(7, LolStats.AramGames(mostlyAram.Reverse().ToArray()));
        Assert.True(LolStats.IsAramPlayer([Game(1, LolStats.AramQueue)]));
        Assert.False(LolStats.IsAramPlayer([]));
        Assert.False(LolStats.IsAramPlayer(null));

        var players = LolStats.AramPlayers([Profile("a", oneAram), Profile("b", aramTooLongAgo), Profile("c", mostlyAram), null]);
        Assert.Equal(new Dictionary<string, int> { ["a"] = 1, ["c"] = 7 }, players);
    }

    [Fact]
    public void OldMatchesGiveTheirLengthInMilliseconds()
    {
        const string json = """
            {"metadata":{"matchId":"EUW1_1"},"info":{"gameCreation":1600000000000,"gameDuration":1500000,"queueId":450,
             "participants":[{"puuid":"me","championName":"Ahri","teamPosition":""}]}}
            """;
        var line = RiotJson.Match(json, "me", new Dictionary<int, (string, string)>())!;
        Assert.Equal(1500, line.DurationSeconds);
        Assert.Equal("Ahri", line.Champion);
        Assert.Null(line.Position);
    }

    [Fact]
    public void RanksAndMasteryAreRead()
    {
        var ranks = RiotJson.Ranks("""
            [{"queueType":"RANKED_FLEX_SR","tier":"GOLD","rank":"II","leaguePoints":40,"wins":10,"losses":8},
             {"queueType":"CHERRY","tier":"GOLD","rank":"I"},
             {"queueType":"RANKED_SOLO_5x5","tier":"MASTER","rank":"I","leaguePoints":120,"wins":90,"losses":70,"hotStreak":true}]
            """);
        Assert.Equal(2, ranks.Count);
        Assert.Equal(new LolRank("RANKED_SOLO_5x5", "MASTER", null, 120, 90, 70, true), ranks[0]);
        Assert.Equal("II", ranks[1].Division);

        var mastery = RiotJson.Mastery("""[{"championId":62,"championLevel":12,"championPoints":150000,"lastPlayTime":1765000000000},{"championId":999}]""",
            new Dictionary<int, (string, string)> { [62] = ("Wukong", "MonkeyKing") });
        Assert.Equal("Wukong", mastery[0].Champion);
        Assert.Equal(12, mastery[0].Level);
        Assert.Equal("#999", mastery[1].Champion);
        Assert.Equal(["a", "b"], RiotJson.MatchIds("""["a","b"]"""));
        Assert.Equal("14.24.1", RiotJson.LatestVersion("""["14.24.1","14.23.1"]"""));
        Assert.Equal(new RiotIdentity("p", "Faker", "KR1"), RiotJson.Identity("""{"puuid":"p","gameName":"Faker","tagLine":"KR1"}"""));
    }

    [Fact]
    public void RanksAreOrdered()
    {
        Assert.Equal(-1, LolStats.Score(null));
        Assert.True(LolStats.Score(new LolRank("RANKED_SOLO_5x5", "GOLD", "I", 0, 0, 0)) > LolStats.Score(new LolRank("RANKED_SOLO_5x5", "GOLD", "II", 99, 0, 0)));
        Assert.True(LolStats.Score(new LolRank("RANKED_SOLO_5x5", "PLATINUM", "IV", 0, 0, 0)) > LolStats.Score(new LolRank("RANKED_SOLO_5x5", "GOLD", "I", 99, 0, 0)));
        Assert.True(LolStats.Score(new LolRank("RANKED_SOLO_5x5", "CHALLENGER", null, 10, 0, 0)) > LolStats.Score(new LolRank("RANKED_SOLO_5x5", "GRANDMASTER", null, 900, 0, 0)) - 500);
    }

    [Fact]
    public void RecentFormLeavesRemakesOut()
    {
        var profile = Profile("p",
            Match("m1", 0, true, "Ahri", 10, 2, 5, cs: 200, minutes: 25),
            Match("m2", 1, true, "Ahri", 4, 4, 4, cs: 150, minutes: 25),
            Match("m3", 2, false, "Jinx", 1, 6, 2, cs: 100, minutes: 25),
            Match("m4", 3, false, "Ahri", 0, 1, 0, cs: 5, minutes: 3));
        var recent = LolStats.Recent(profile)!;

        Assert.Equal(3, recent.Matches);
        Assert.Equal(2, recent.Wins);
        Assert.Equal("WWL", recent.Form);
        Assert.Equal(2, recent.Streak);
        Assert.Equal(6.0, recent.CsPerMinute, 3);
        Assert.Equal((15 + 11) / 12.0, recent.Kda, 3);

        var top = LolStats.TopChampions(profile);
        Assert.Equal("Ahri", top[0].Champion);
        Assert.Equal(2, top[0].Games);
        Assert.Equal(2, top[0].Wins);
    }

    [Fact]
    public void FreshMatchesJoinTheSavedOnes()
    {
        var saved = Enumerable.Range(1, 19).Select(index => Match("old" + index, 10 + index, true, "Ahri", 1, 1, 1)).ToArray();
        var fresh = new[] { Match("new", 0, false, "Jinx", 1, 1, 1), Match("old1", 11, true, "Ahri", 1, 1, 1), Match("new2", 1, true, "Lux", 1, 1, 1) };
        var merged = LolStats.Merge(fresh, saved);

        Assert.Equal(LolStats.KeptMatches, merged.Count);
        Assert.Equal(["new", "new2", "old1"], merged.Take(3).Select(match => match.MatchId));
        Assert.Single(merged, match => match.MatchId == "old1");
    }

    [Fact]
    public void GamesTogetherAreMatchesOnSeveralCards()
    {
        var kai = new LolCard(Kai, true, Account(Kai, "kai"), Cached(Kai, "kai", Profile("kai", Match("a", 0, true, "Ahri", 5, 1, 5), Match("b", 1, false, "Ahri", 1, 5, 1))));
        var kaiSmurf = new LolCard(Kai, true, Account(Kai, "kai2"), Cached(Kai, "kai2", Profile("kai2", Match("a", 0, true, "Lux", 1, 1, 1))));
        var mira = new LolCard(Mira, true, Account(Mira, "mira"), Cached(Mira, "mira", Profile("mira", Match("a", 0, true, "Jinx", 3, 3, 3), Match("c", 2, true, "Jinx", 1, 1, 1))));
        var taro = new LolCard(Taro, false, null, null);

        var together = LolStats.Together([kai, kaiSmurf, mira, taro]);

        var game = Assert.Single(together);
        Assert.Equal("a", game.MatchId);
        Assert.Equal([Kai, Mira], game.Players.Select(player => player.UserId));
        Assert.True(game.Won);
        Assert.Equal(new WinRecord(1, 1), LolStats.WithGroup(together)[Mira]);
    }

    [Fact]
    public async Task LinkingChecksTheRiotIdAndWhoOwnsIt()
    {
        using var fixture = await Fixture.CreateAsync();
        fixture.Riot.Add("Faker", "KR1", "puuid-faker");

        var typo = await fixture.Sender.Send(new LinkRiotCommand(Kai, "Faker", "kr"));
        Assert.Equal("Players.RiotIdInput", typo.Error.Code);
        var server = await fixture.Sender.Send(new LinkRiotCommand(Kai, "Faker#KR1", "moon"));
        Assert.Equal("Players.RiotRegion", server.Error.Code);
        var missing = await fixture.Sender.Send(new LinkRiotCommand(Kai, "Nobody#KR1", "kr"));
        Assert.Equal("Players.RiotNotFound", missing.Error.Code);

        var linked = await fixture.Sender.Send(new LinkRiotCommand(Kai, "faker#kr1", "KR"));
        Assert.True(linked.IsSuccess);
        Assert.Equal("Faker#KR1", linked.Value.RiotId);
        Assert.Equal("kr", linked.Value.Region);
        Assert.True(linked.Value.IsMain);

        var taken = await fixture.Sender.Send(new LinkRiotCommand(Mira, "Faker#KR1", "kr"));
        Assert.Equal("Players.RiotTaken", taken.Error.Code);
        var again = await fixture.Sender.Send(new LinkRiotCommand(Kai, "Faker#KR1", "kr"));
        Assert.Equal("Players.RiotAlreadyYours", again.Error.Code);
        // Not sharing: nothing was fetched.
        Assert.Equal(0, fixture.Riot.Fetches);
    }

    [Fact]
    public async Task WithoutAKeyNothingLinks()
    {
        using var fixture = await Fixture.CreateAsync();
        fixture.Riot.Enabled = false;
        var result = await fixture.Sender.Send(new LinkRiotCommand(Kai, "Faker#KR1", "kr"));
        Assert.Equal("Players.RiotOff", result.Error.Code);
    }

    [Fact]
    public async Task SharedAccountsAreFetchedAndHiddenOnesDeleted()
    {
        using var fixture = await Fixture.CreateAsync();
        fixture.Riot.Add("Main", "EUW", "kai-main", Match("m1", 0, true, "Ahri", 5, 1, 5));
        fixture.Riot.Add("Smurf", "EUW", "kai-smurf", Match("m2", 0, true, "Lux", 5, 1, 5));
        await fixture.Sender.Send(new SetStatsSharingCommand(Kai, true));

        await fixture.Sender.Send(new LinkRiotCommand(Kai, "Main#EUW", "euw1"));
        var smurf = (await fixture.Sender.Send(new LinkRiotCommand(Kai, "Smurf#EUW", "euw1"))).Value;
        Assert.False(smurf.IsMain);
        var mine = (await fixture.Sender.Send(new GetMyStatsQuery(Kai))).Value;
        Assert.Equal(2, mine.Riot.Count);
        Assert.All(mine.Riot, item => Assert.NotNull(item.Profile));
        Assert.Equal("Main", mine.Riot[0].Account.GameName);

        await fixture.Sender.Send(new SetRiotStatsCommand(Kai, "kai-smurf", false));
        mine = (await fixture.Sender.Send(new GetMyStatsQuery(Kai))).Value;
        Assert.Null(mine.Riot.Single(item => item.Account.Puuid == "kai-smurf").Lol);

        // A refresh asks again with the saved card, so known matches aren't read twice; new ones are added.
        fixture.Clock.Advance(TimeSpan.FromMinutes(5));
        fixture.Riot.Add("Main", "EUW", "kai-main", Match("m3", -1, false, "Jinx", 1, 1, 1));
        await fixture.Sender.Send(new RefreshMyStatsCommand(Kai));
        Assert.Equal(["m1"], fixture.Riot.LastPrevious!.Matches.Select(match => match.MatchId));
        mine = (await fixture.Sender.Send(new GetMyStatsQuery(Kai))).Value;
        Assert.Equal(["m3", "m1"], mine.Riot[0].Profile!.Matches.Select(match => match.MatchId));

        await fixture.Sender.Send(new SetStatsSharingCommand(Kai, false));
        mine = (await fixture.Sender.Send(new GetMyStatsQuery(Kai))).Value;
        Assert.All(mine.Riot, item => Assert.Null(item.Lol));

        await fixture.Sender.Send(new UnlinkRiotCommand(Kai, "kai-main"));
        mine = (await fixture.Sender.Send(new GetMyStatsQuery(Kai))).Value;
        Assert.True(Assert.Single(mine.Riot).Account.IsMain);
    }

    [Fact]
    public async Task HidingEverySteamAccountKeepsLolShared()
    {
        using var fixture = await Fixture.CreateAsync();
        fixture.Riot.Add("Main", "EUW", "kai-main", Match("m1", 0, true, "Ahri", 5, 1, 5));
        await fixture.Sender.Send(new LinkSteamCommand(Kai, "76561198000000001"));
        await fixture.Sender.Send(new SetStatsSharingCommand(Kai, true));
        await fixture.Sender.Send(new LinkRiotCommand(Kai, "Main#EUW", "euw1"));

        // No Steam account picked, but a Riot account is shown: sharing stays on for League of Legends.
        var mine = (await fixture.Sender.Send(new SetStatsAccountsCommand(Kai, []))).Value;
        Assert.True(mine.Shares);
        Assert.All(mine.Accounts, item => Assert.False(item.Show));
        Assert.NotNull(Assert.Single(mine.Riot).Profile);

        // With the Riot account hidden too, none means off.
        await fixture.Sender.Send(new SetRiotStatsCommand(Kai, "kai-main", false));
        mine = (await fixture.Sender.Send(new SetStatsAccountsCommand(Kai, []))).Value;
        Assert.False(mine.Shares);
    }

    [Fact]
    public async Task TheServerSeesEverySharingMembersCards()
    {
        using var fixture = await Fixture.CreateAsync();
        fixture.Riot.Add("Main", "EUW", "kai-main", Match("m1", 0, true, "Ahri", 5, 1, 5));
        fixture.Riot.Add("Hidden", "EUW", "kai-hidden", Match("m2", 0, true, "Lux", 5, 1, 5));
        fixture.Riot.Add("Mira", "EUW", "mira-main", Match("m3", 0, false, "Jinx", 1, 4, 2));
        await fixture.Sender.Send(new SetStatsSharingCommand(Kai, true));
        await fixture.Sender.Send(new LinkRiotCommand(Kai, "Main#EUW", "euw1"));
        await fixture.Sender.Send(new LinkRiotCommand(Kai, "Hidden#EUW", "euw1"));
        await fixture.Sender.Send(new SetRiotStatsCommand(Kai, "kai-hidden", false));
        // Mira links an account but doesn't share; Taro shares without any Riot account.
        await fixture.Sender.Send(new LinkRiotCommand(Mira, "Mira#EUW", "euw1"));
        await fixture.Sender.Send(new SetStatsSharingCommand(Taro, true));

        var server = (await fixture.Sender.Send(new GetServerStatsQuery(Guild, [Kai, Mira, Taro, Kai], StatsGame.Lol))).Value;
        var card = Assert.Single(server.LolCards);
        Assert.Equal((Kai, "kai-main"), (card.UserId, card.Account!.Puuid));
        Assert.Equal(["m1"], card.Profile!.Matches.Select(match => match.MatchId));
        Assert.Equal(2, server.Sharing);
        Assert.Empty(server.Cards);

        // Only the members asked about are listed.
        Assert.Empty((await fixture.Sender.Send(new GetServerStatsQuery(Guild, [Mira, Taro], StatsGame.Lol))).Value.LolCards);
    }

    [Fact]
    public async Task FindAramPlayersChecksTheOtherPlayersOfASharedMatch()
    {
        using var fixture = await Fixture.CreateAsync();
        LolPlayer Player(string puuid, int team) => new(puuid, puuid + "#EUW", "Lux", "Lux", team, team == 100, 1, 1, 1, 100, 10, [0, 0, 0, 0, 0, 0, 0], 9000, 9000, null);
        var match = Match("EUW1_42", 1, true, "Lux", 1, 1, 1) with
        {
            Players = [Player("kai-main", 100), Player("ally", 100), Player("foe", 200), Player("quiet", 200)]
        };
        fixture.Riot.Add("Main", "EUW", "kai-main", match);
        await fixture.Sender.Send(new SetStatsSharingCommand(Kai, true));
        await fixture.Sender.Send(new LinkRiotCommand(Kai, "Main#EUW", "euw1"));
        fixture.Riot.Aram["ally"] = 3;
        fixture.Riot.Aram["foe"] = 0;
        fixture.Riot.Aram["quiet"] = 1;

        // Only the match's other players are asked about (not the linked account), and they show on the cards' data.
        var found = (await fixture.Sender.Send(new FindAramPlayersCommand(Mira, "EUW1_42"))).Value;
        Assert.Equal(new AramSearch(3, 2, 0), found);
        Assert.Equal(["ally", "foe", "quiet"], fixture.Riot.AramAsked);
        var mine = (await fixture.Sender.Send(new GetMyStatsQuery(Kai))).Value;
        Assert.Equal(new Dictionary<string, int> { ["ally"] = 3, ["quiet"] = 1 }, mine.LolAram);

        // Checked today: nothing is asked again. A day later they are.
        fixture.Riot.AramAsked.Clear();
        Assert.Equal(new AramSearch(0, 2, 0), (await fixture.Sender.Send(new FindAramPlayersCommand(Mira, "EUW1_42"))).Value);
        Assert.Empty(fixture.Riot.AramAsked);
        fixture.Clock.Advance(LolStats.AramCheckedFor);
        fixture.Riot.Aram.Remove("foe");
        // Riot stops answering at "foe": the rest waits for the next press.
        Assert.Equal(new AramSearch(1, 2, 2), (await fixture.Sender.Send(new FindAramPlayersCommand(Mira, "EUW1_42"))).Value);

        // Unknown matches and a bot without a key are refused.
        Assert.Equal("Stats.AramMatch", (await fixture.Sender.Send(new FindAramPlayersCommand(Mira, "EUW1_1"))).Error.Code);
        fixture.Riot.Enabled = false;
        Assert.Equal("Stats.AramOff", (await fixture.Sender.Send(new FindAramPlayersCommand(Mira, "EUW1_42"))).Error.Code);
    }

    [Fact]
    public async Task FindAramPlayersKeepsToTheCallBudget()
    {
        using var fixture = await Fixture.CreateAsync();
        LolPlayer Player(string puuid) => new(puuid, "", "Lux", "Lux", 100, true, 1, 1, 1, 100, 10, [0, 0, 0, 0, 0, 0, 0], 9000, 9000, null);
        // Enough matches of strangers to use up the budget.
        var matches = Enumerable.Range(0, 5).Select(index => Match($"EUW1_{index}", index, true, "Lux", 1, 1, 1) with
        {
            Players = [Player("kai-main"), .. Enumerable.Range(0, 9).Select(other => Player($"p{index}-{other}"))]
        }).ToArray();
        foreach (var match in matches)
            foreach (var player in match.Players)
                fixture.Riot.Aram[player.Puuid] = 0;
        fixture.Riot.Add("Main", "EUW", "kai-main", matches);
        await fixture.Sender.Send(new SetStatsSharingCommand(Kai, true));
        await fixture.Sender.Send(new LinkRiotCommand(Kai, "Main#EUW", "euw1"));

        int checkedPlayers = 0;
        for (int index = 0; index < 3; index++)
            checkedPlayers += (await fixture.Sender.Send(new FindAramPlayersCommand(Kai, $"EUW1_{index}"))).Value.Checked;
        var last = (await fixture.Sender.Send(new FindAramPlayersCommand(Kai, "EUW1_3"))).Value;
        Assert.Equal(LolStats.AramPlayersPerWindow, checkedPlayers + last.Checked);
        Assert.Equal(9 - last.Checked, last.Left);
        Assert.Equal("Stats.AramBusy", (await fixture.Sender.Send(new FindAramPlayersCommand(Kai, "EUW1_4"))).Error.Code);

        // The budget is back once the window has passed.
        fixture.Clock.Advance(LolStats.AramBudgetWindow + TimeSpan.FromSeconds(1));
        Assert.Equal(9, (await fixture.Sender.Send(new FindAramPlayersCommand(Kai, "EUW1_4"))).Value.Checked);
    }

    [Fact]
    public async Task ARefreshGivesOlderSavedMatchesTheirPlayers()
    {
        // The preview's Riot answers, through the real Riot client.
        using var riot = new RiotDirectory(new PreviewClients(),
            new ConfigurationBuilder().AddInMemoryCollection([new("Riot:ApiKey", "test")]).Build(),
            Microsoft.Extensions.Logging.Abstractions.NullLogger<RiotDirectory>.Instance);
        string puuid = (await riot.FindAsync("Older", "EUW", "euw1", CancellationToken.None)).Profile!.Puuid;
        var fresh = (await riot.GetLolAsync(puuid, "euw1", null, CancellationToken.None)).Profile!;
        Assert.Equal(LolStats.MatchesPerFetch, fresh.Matches.Count);

        // A card saved before players were kept: the latest matches and older ones past them, all without players.
        int newest = fresh.Matches.Max(match => int.Parse(match.MatchId.Split('_')[1], System.Globalization.CultureInfo.InvariantCulture));
        var older = Enumerable.Range(newest + 1, 3).Select(number => Match($"EUW1_{number}", 1000 + number, true, "Lux", 1, 1, 1));
        var saved = fresh with { Matches = [.. fresh.Matches.Select(match => match with { Players = [] }), .. older] };

        var again = (await riot.GetLolAsync(puuid, "euw1", saved, CancellationToken.None)).Profile!;
        Assert.True(again.Matches.Count > LolStats.MatchesPerFetch);
        Assert.All(again.Matches, match => Assert.Equal(10, match.Players.Count));
    }

    private sealed class PreviewClients : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(new HappyMix.Bot.Preview.PreviewRiot(), disposeHandler: true);
    }

    [Fact]
    public void MatchIdsGiveTheirServer()
    {
        Assert.Equal("euw1", LolStats.RegionOfMatch("EUW1_7001"));
        Assert.Equal("kr", LolStats.RegionOfMatch("KR_123"));
        Assert.Null(LolStats.RegionOfMatch("MOON_1"));
        Assert.Null(LolStats.RegionOfMatch("nothing"));
        var merged = LolStats.WithChecked(new Dictionary<string, int> { ["a"] = 2 }, new Dictionary<string, int> { ["a"] = 9, ["b"] = 1 });
        Assert.Equal(new Dictionary<string, int> { ["a"] = 2, ["b"] = 1 }, merged);
    }

    [Fact]
    public async Task GroupsWithBothGamesKeepTheirCardsApart()
    {
        using var fixture = await Fixture.CreateAsync();
        var groupId = await fixture.CreateGroupAsync();
        fixture.Riot.Add("Kai", "EUW", "kai", Match("EUW1_1", 0, true, "Ahri", 5, 1, 5), Match("EUW1_2", 1, false, "Ahri", 1, 5, 1));
        fixture.Riot.Add("Mira", "EUW", "mira", Match("EUW1_1", 0, true, "Jinx", 3, 3, 3));
        foreach (ulong user in new[] { Kai, Mira })
            await fixture.Sender.Send(new SetStatsSharingCommand(user, true));
        await fixture.Sender.Send(new LinkRiotCommand(Kai, "Kai#EUW", "euw1"));
        await fixture.Sender.Send(new LinkRiotCommand(Mira, "Mira#EUW", "euw1"));

        var stats = (await fixture.Sender.Send(new GetGroupStatsQuery(new GroupActor(Guild, Kai, false), groupId))).Value;

        Assert.Equal([StatsGame.Dota2, StatsGame.Lol], stats.Games);
        Assert.Equal(3, stats.LolCards.Count);
        Assert.False(stats.LolCards.Single(card => card.UserId == Taro).Shares);
        Assert.Equal("EUW1_1", Assert.Single(stats.LolGames).MatchId);
        Assert.Equal(new WinRecord(1, 1), stats.LolWithGroup[Kai]);
        Assert.True(stats.RiotLinked);
        Assert.Equal(2, stats.Sharing);
        // The Dota 2 cards are still one per member, without League of Legends data.
        Assert.All(stats.Cards, card => Assert.Null(card.Dota));
    }

    private static LolMatch Match(string id, int hoursAgo, bool won, string champion, int kills, int deaths, int assists, int cs = 150, int minutes = 30) =>
        new(id, Now.AddHours(-hoursAgo), minutes * 60, 420, won, champion, champion, kills, deaths, assists, cs, 20, [0, 0, 0, 0, 0, 0, 0], 10000, 20000, "MIDDLE");

    private static LolProfile Profile(string puuid, params LolMatch[] matches) => new(puuid, "", "euw1", 100, 1, "14.24.1", [], matches, []);

    private static RiotAccount Account(ulong user, string puuid) => new(user, puuid, puuid, "EUW", "euw1", Now);

    private static CachedStats Cached(ulong user, string puuid, LolProfile profile) =>
        new(user, StatsGame.Lol, StatsStatus.Ok, System.Text.Json.JsonSerializer.Serialize(profile, GameStats.Json), Now) { SteamId = puuid };

    /// <summary>The Riot API with made-up accounts: Riot IDs to puuids, and a card per puuid with its matches.</summary>
    internal sealed class FakeRiot : IRiotDirectory
    {
        private readonly Dictionary<string, (RiotIdentity Identity, List<LolMatch> Matches)> accounts = new(StringComparer.OrdinalIgnoreCase);
        public bool Enabled { get; set; } = true;
        public int Fetches { get; private set; }
        public LolProfile? LastPrevious { get; private set; }

        /// <summary>Adds the account, or more matches to it (newest first in the answer).</summary>
        public void Add(string name, string tag, string puuid, params LolMatch[] matches)
        {
            string key = name + "#" + tag;
            if (!accounts.TryGetValue(key, out var known))
                accounts[key] = known = (new RiotIdentity(puuid, name, tag), []);
            known.Matches.InsertRange(0, matches);
        }

        /// <summary>ARAM games in each player's latest matches; a player missing here makes Riot "not answer".</summary>
        public Dictionary<string, int> Aram { get; } = new(StringComparer.Ordinal);
        public List<string> AramAsked { get; } = [];

        public Task<int?> CountAramAsync(string puuid, string region, CancellationToken cancellationToken)
        {
            AramAsked.Add(puuid);
            return Task.FromResult(Aram.TryGetValue(puuid, out int games) ? games : (int?)null);
        }

        public Task<StatsFetch<RiotIdentity>> FindAsync(string gameName, string tagLine, string region, CancellationToken cancellationToken) =>
            Task.FromResult(accounts.TryGetValue(gameName + "#" + tagLine, out var found)
                ? new StatsFetch<RiotIdentity>(StatsStatus.Ok, found.Identity)
                : new StatsFetch<RiotIdentity>(StatsStatus.NoAccount, null, "not found"));

        public Task<StatsFetch<LolProfile>> GetLolAsync(string puuid, string region, LolProfile? previous, CancellationToken cancellationToken)
        {
            Fetches++;
            LastPrevious = previous;
            var found = accounts.Values.FirstOrDefault(item => item.Identity.Puuid == puuid);
            return Task.FromResult(found.Identity is null
                ? new StatsFetch<LolProfile>(StatsStatus.NoAccount, null, "no profile")
                : new StatsFetch<LolProfile>(StatsStatus.Ok, new LolProfile(puuid, found.Identity.GameName + "#" + found.Identity.TagLine, region, 100, 1, "14.24.1",
                    [new LolRank("RANKED_SOLO_5x5", "GOLD", "II", 50, 10, 8)], found.Matches.Take(LolStats.MatchesPerFetch).ToArray(), [])));
        }
    }

    private sealed class NoStats : IGameStatsDirectory
    {
        public bool Cs2Enabled => false;
        public Task<StatsFetch<DotaProfile>> GetDotaAsync(string steamId64, CancellationToken cancellationToken) =>
            Task.FromResult(new StatsFetch<DotaProfile>(StatsStatus.NoPublicData, null));
        public Task<StatsFetch<Cs2Profile>> GetCs2Async(string steamId64, CancellationToken cancellationToken) =>
            Task.FromResult(new StatsFetch<Cs2Profile>(StatsStatus.NoAccount, null));
        public Task<StatsFetch<IReadOnlyList<PlayerMatch>>> GetMatchesAsync(ulong userId, StatsGame game, string steamId64, IReadOnlySet<string> known,
            CancellationToken cancellationToken) => Task.FromResult(new StatsFetch<IReadOnlyList<PlayerMatch>>(StatsStatus.Ok, []));
    }

    private sealed class Fixture : IDisposable
    {
        private SqliteTestDatabase database = null!;
        private ServiceProvider application = null!;
        public LiveTests.MutableClock Clock { get; } = new(Now);
        public FakeRiot Riot { get; } = new();
        public ISender Sender => application.GetRequiredService<ISender>();

        public static async Task<Fixture> CreateAsync()
        {
            var fixture = new Fixture { database = await SqliteTestDatabase.CreateAsync() };
            var storage = fixture.database.Services;
            fixture.application = new ServiceCollection().AddLogging()
                .AddSingleton(storage.GetRequiredService<IGuildGroupStore>())
                .AddSingleton(storage.GetRequiredService<IGuildSettingsStore>())
                .AddSingleton(storage.GetRequiredService<IAccountLinkStore>())
                .AddSingleton(storage.GetRequiredService<IPlayerGameStore>())
                .AddSingleton(storage.GetRequiredService<IGameStatsStore>())
                .AddSingleton(storage.GetRequiredService<IRiotAccountStore>())
                .AddSingleton<IClock>(fixture.Clock)
                .AddSingleton<ISteamDirectory>(new PlayerGameTests.FakeSteam())
                .AddSingleton<IGameStatsDirectory>(new NoStats())
                .AddSingleton<IRiotDirectory>(fixture.Riot)
                .AddApplication().BuildServiceProvider();
            return fixture;
        }

        /// <summary>"Squad": Kai organizes, Mira and Taro are members; it plays Dota 2 and League of Legends.</summary>
        public async Task<Guid> CreateGroupAsync()
        {
            var groups = database.Services.GetRequiredService<IGuildGroupStore>();
            await groups.UpdateAsync(Guild, "Squad", _ => new GuildGroup("Squad", Kai, [Kai, Mira, Taro], []));
            var groupId = (await groups.ListAsync(Guild)).Single().Id;
            await groups.SaveGameAsync(Guild, new GroupGame(Guid.NewGuid(), groupId, "Dota 2", GroupGame.SteamProvider, "570"));
            await groups.SaveGameAsync(Guild, new GroupGame(Guid.NewGuid(), groupId, "League of Legends", GroupGame.IgdbProvider, LolStats.IgdbId));
            return groupId;
        }

        public void Dispose()
        {
            application?.Dispose();
            database?.Dispose();
        }
    }
}
