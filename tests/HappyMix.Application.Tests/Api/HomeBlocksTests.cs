using System.Text.Json;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Home;
using HappyMix.Application.Stats;

namespace HappyMix.Application.Tests.Api;

public sealed class HomeBlocksTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 22, 18, 0, 0, TimeSpan.Zero);

    private static CachedStats Cached<T>(StatsGame game, T profile) => new(1, game, StatsStatus.Ok, JsonSerializer.Serialize(profile, GameStats.Json), Now);

    private static HomeFreePerson Free(ulong id, double start, double end) => new(id, [new HomeFreeSpan(start, end)]);

    [Fact]
    public void OnlyGamesWithStatsAreShownAndTheMainAccountComesFirst()
    {
        var twink = new AccountStats(new SteamAccount(1, "76561198000000002", true, Now, null) { IsMain = false },
            Cached(StatsGame.Dota2, new DotaProfile(2, null, 11, null, 1, 0, [])), null);
        var main = new AccountStats(new SteamAccount(1, "76561198000000001", true, Now, null),
            Cached(StatsGame.Dota2, new DotaProfile(1, null, 54, null, 12, 8, [])), null);
        var (dota, cs2, lol) = HomeHandlers.Stats(new MyStats(true, null, null, null, true) { Accounts = [twink, main] });
        Assert.Equal(new HomeDota(5, 4, null, 12, 8), dota);
        Assert.Null(cs2);
        Assert.Null(lol);
        Assert.Equal((null, null, null), HomeHandlers.Stats(new MyStats(false, null, null, null, true) { Accounts = [main] }));
    }

    [Fact]
    public void LeagueShowsTheSoloRankWhenThereIsOne()
    {
        LolRank flex = new("RANKED_FLEX_SR", "GOLD", "II", 40, 10, 9), solo = new("RANKED_SOLO_5x5", "SILVER", "I", 75, 20, 15);
        HomeLol? Of(params LolRank[] ranks) => HomeHandlers.Stats(new MyStats(true, null, null, null, false)
        {
            Riot = [new RiotStats(new RiotAccount(1, "p", "Name", "EUW", "euw1", Now), Cached(StatsGame.Lol, new LolProfile("p", "Name#EUW", "euw1", 30, null, null, ranks, [], [])))]
        }).Item3;
        Assert.Equal(new HomeLol("SILVER", "I", 75, 20, 15, false), Of(flex, solo));
        Assert.Equal(new HomeLol("GOLD", "II", 40, 10, 9, true), Of(flex));
        Assert.Equal(new HomeLol(null, null, 0, 0, 0, false), Of());
    }

    [Theory]
    // The bot's channel, the member's, others with the bot, administrator, only administrators call → what to do.
    [InlineData(1, 1, 3, false, false, HomeSoundpadStep.Ready)]
    [InlineData(0, 1, 0, false, false, HomeSoundpadStep.Call)]
    [InlineData(0, 0, 0, false, false, HomeSoundpadStep.JoinVoice)]
    [InlineData(0, 1, 0, false, true, HomeSoundpadStep.AskAdmin)]
    [InlineData(0, 1, 0, true, true, HomeSoundpadStep.Call)]
    [InlineData(1, 2, 3, false, false, HomeSoundpadStep.JoinBot)] // busy with others
    [InlineData(1, 2, 0, false, false, HomeSoundpadStep.Call)]
    [InlineData(1, 2, 3, true, false, HomeSoundpadStep.Call)]
    [InlineData(1, 0, 0, true, false, HomeSoundpadStep.JoinBot)]
    public void TheSoundpadSaysWhatToDoFirst(int bot, int member, int others, bool isAdmin, bool onlyAdmins, HomeSoundpadStep step)
    {
        static ulong? Channel(int id) => id == 0 ? null : (ulong)id;
        var settings = new SoundpadSettings(1, true, onlyAdmins ? SoundpadCallers.Admins : SoundpadCallers.Everyone);
        Assert.Equal(step, HomeSoundpadHandler.Step(settings, Channel(bot), Channel(member), others, isAdmin));
        if (bot != 0)
            Assert.Equal(HomeSoundpadStep.Ready, HomeSoundpadHandler.Step(settings with { MustBeInChannel = false }, Channel(bot), Channel(member), others, isAdmin));
    }

    [Fact]
    public void TheBestTimeHasTheMostPeopleForAtLeastAnHour()
    {
        Assert.Equal((new HomeFreeSpan(21, 23), 3), HomeHandlers.Best([Free(1, 20, 24), Free(2, 19, 23), Free(3, 18, 21), Free(4, 21, 24)]));
        // Three people for half an hour is too short: two people for longer wins.
        Assert.Equal((new HomeFreeSpan(19, 21.5), 2), HomeHandlers.Best([Free(1, 19, 21.5), Free(2, 19, 24), Free(3, 21, 22)]));
        Assert.Equal((null, 0), HomeHandlers.Best([Free(1, 18, 24)]));
    }
}
