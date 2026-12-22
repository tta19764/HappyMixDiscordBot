using Discord;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Bot.Services;
using HappyMix.Domain.Esports;

namespace HappyMix.Application.Tests.Matches;

/// <summary>Esports posts list the server's bets, and the result post says who won and who lost coins.</summary>
public sealed class BetPostsTests
{
    private static readonly EsportsMatch Match = new(7, "A vs B", DateTimeOffset.UnixEpoch, "finished", "Major", "Playoffs",
        [new EsportsOpponent(100, "A"), new EsportsOpponent(200, "B")], [], [], 100);

    private static CoinBet Bet(long id, ulong user, long team, long amount) =>
        new(id, 1, user, (int)Match.Game, Match.Id, team, team == 100 ? "A" : "B", amount, DateTimeOffset.UnixEpoch, Match.Name, null);

    [Fact]
    public void ThePostListsEachBetWithItsTeamsCoefficient()
    {
        var embed = new EmbedBuilder();
        DiscordMatchAnnouncementPublisher.AddBets(embed, [Bet(1, 11, 100, 30), Bet(2, 22, 200, 60)], "en");

        var field = Assert.Single(embed.Fields);
        Assert.Equal("Bets · 90 coins", field.Name);
        Assert.Equal("<@22>: 60 on B (×1.50)\n<@11>: 30 on A (×3.00)", field.Value);
    }

    [Fact]
    public void SomeoneWhoBetSeveralTimesShowsOncePerTeam()
    {
        var bets = new[] { Bet(1, 11, 100, 30), Bet(2, 22, 200, 60), Bet(3, 11, 100, 20), Bet(4, 11, 200, 10) };
        var started = new EmbedBuilder();
        DiscordMatchAnnouncementPublisher.AddBets(started, bets, "en");
        Assert.Equal("<@22>: 60 on B (×1.71)\n<@11>: 50 on A (×2.40)\n<@11>: 10 on B (×1.71)", Assert.Single(started.Fields).Value);

        // 120 staked, 50 on A: the 30 and the 20 pay 72 and 48.
        var result = new EmbedBuilder();
        DiscordMatchAnnouncementPublisher.AddBetResults(result, Match, bets, "en");
        Assert.Equal("<@11>: gets 120 (bet 50 on A)", result.Fields[0].Value);
        Assert.Equal("<@22>: −60 on B\n<@11>: −10 on B", result.Fields[1].Value);
    }

    [Fact]
    public void EachBetAtABookmakersCoefficientShowsItsOwn()
    {
        CoinBet[] bets = [Bet(1, 11, 100, 50) with { Pays = 1.5m }, Bet(2, 22, 100, 20) with { Pays = 2m }];
        var started = new EmbedBuilder();
        DiscordMatchAnnouncementPublisher.AddBets(started, bets, "en");
        Assert.Contains("×1.50", ((string)started.Fields[0].Value).Split('\n')[0]);
        Assert.Contains("×2.00", ((string)started.Fields[0].Value).Split('\n')[1]);
        // Everyone bet on the winner, and they are still paid.
        var result = new EmbedBuilder();
        DiscordMatchAnnouncementPublisher.AddBetResults(result, Match, bets, "en");
        Assert.Equal("<@11>: gets 75 (bet 50 on A)\n<@22>: gets 40 (bet 20 on A)", Assert.Single(result.Fields).Value);
        // Everyone bet on the loser, and nobody gets anything back.
        var lost = new EmbedBuilder();
        DiscordMatchAnnouncementPublisher.AddBetResults(lost, Match with { WinnerId = 200 }, bets, "en");
        Assert.Equal("<@11>: −50 on A\n<@22>: −20 on A", Assert.Single(lost.Fields).Value);
    }

    [Fact]
    public void NoBetsMeansNoField()
    {
        var embed = new EmbedBuilder();
        DiscordMatchAnnouncementPublisher.AddBets(embed, [], "en");
        DiscordMatchAnnouncementPublisher.AddBetResults(embed, Match, [], "en");
        Assert.Empty(embed.Fields);
    }

    [Fact]
    public void TheResultNamesWinnersWithWhatTheyGetAndLosersWithWhatTheyLost()
    {
        var embed = new EmbedBuilder();
        DiscordMatchAnnouncementPublisher.AddBetResults(embed, Match, [Bet(1, 11, 100, 30), Bet(2, 22, 200, 60), Bet(3, 33, 100, 15)], "en");

        Assert.Equal(2, embed.Fields.Count);
        Assert.Equal("Won the bet (×2.33)", embed.Fields[0].Name);
        Assert.Equal("<@11>: gets 70 (bet 30 on A)\n<@33>: gets 35 (bet 15 on A)", embed.Fields[0].Value);
        Assert.Equal("Lost the bet", embed.Fields[1].Name);
        Assert.Equal("<@22>: −60 on B", embed.Fields[1].Value);
    }

    [Fact]
    public void WithEveryoneOnOneSideTheCoinsGoBack()
    {
        var embed = new EmbedBuilder();
        DiscordMatchAnnouncementPublisher.AddBetResults(embed, Match with { WinnerId = 200 }, [Bet(1, 11, 100, 30)], "uk");

        var field = Assert.Single(embed.Fields);
        Assert.Equal("Ніхто не виграв і не програв: усім повертаються їхні монети.\n<@11>: 30 повернуто", field.Value);
    }

    [Fact]
    public void ALongListIsCutShortUnderDiscordsLimit()
    {
        var embed = new EmbedBuilder();
        DiscordMatchAnnouncementPublisher.AddBets(embed, Enumerable.Range(1, 60).Select(i => Bet(i, 100_000_000_000_000_000 + (ulong)i, 100, 10)).ToArray(), "en");

        string value = Assert.Single(embed.Fields).Value.ToString()!;
        Assert.True(value.Length <= 1024);
        Assert.Matches(@"…and \d+ more$", value);
    }
}
