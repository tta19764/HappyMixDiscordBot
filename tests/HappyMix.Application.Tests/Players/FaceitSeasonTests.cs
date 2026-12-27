using System.Text.Json;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Groups;
using HappyMix.Application.Stats;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Infrastructure.Stats;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Players;

public sealed class FaceitSeasonTests
{
    private const ulong Kai = 11, Mira = 12;
    private const string KaiSteam = "76561198071723795", MiraSteam = "76561198000100001";
    private static readonly DateTimeOffset Now = new(2026, 12, 20, 12, 0, 0, TimeSpan.Zero);
    private static FaceitSeason Season(int number) => FaceitSeasons.All.Single(season => season.Number == number);

    private static Cs2Profile Card(string id, int matches) => new(id, id, 8, 1600, matches, 52, 1.1, 45, []);

    private static FaceitMatch Match(ulong user, string steam, DateTimeOffset at, bool won = true, string map = "de_nuke", double? adr = 80, int rounds = 20, double killDeath = 1) =>
        new(user, steam, $"m-{at.ToUnixTimeSeconds()}", 1, at, won, map, 15, 15, 4, killDeath, adr, 50, rounds, won ? 13 : 7, won ? 7 : 13);

    [Fact]
    public void SeasonsFollowEachOtherAndTheGapBelongsToNone()
    {
        Assert.Equal(Enumerable.Range(1, FaceitSeasons.All.Count), FaceitSeasons.All.Select(season => season.Number));
        Assert.All(FaceitSeasons.All.Zip(FaceitSeasons.All.Skip(1)), pair => Assert.True(pair.First.StartsAt < FaceitSeasons.Until(pair.First) && FaceitSeasons.Until(pair.First) <= pair.Second.StartsAt));
        // Season 10 starts by itself; until then season 9 is the last one, also in the hours between them.
        var gap = new DateTimeOffset(2026, 12, 9, 3, 0, 0, TimeSpan.Zero);
        Assert.Equal((9, 9, 10), (FaceitSeasons.Current(gap.AddDays(-5)).Number, FaceitSeasons.Current(gap).Number, FaceitSeasons.Current(gap.AddHours(9)).Number));
        Assert.DoesNotContain(FaceitSeasons.All, season => FaceitSeasons.Has(season, gap));
        Assert.True(FaceitSeasons.Has(Season(10), Now.AddYears(1)));
        Assert.Null(FaceitSeasons.Before(Season(1)));
    }

    [Fact]
    public void ASeasonIsCountedFromItsMatches()
    {
        var start = Season(9).StartsAt;
        FaceitMatch[] matches =
        [
            Match(Kai, KaiSteam, start.AddDays(1), false, "de_mirage", 60, 20, 0.5), Match(Kai, KaiSteam, start.AddDays(2), true, "de_nuke", 100, 30, 1.5),
            Match(Kai, KaiSteam, start.AddDays(3), true, "de_nuke", null, 20, 1), Match(Kai, KaiSteam, start.AddDays(4), true, "de_mirage", null, 20, 1)
        ];
        var card = Card("k", 900) with { EloHistory = [new EloPoint(new DateOnly(2026, 12, 1), 1700), new EloPoint(new DateOnly(2026, 12, 7), 1760), new EloPoint(new DateOnly(2026, 12, 15), 1500)] };
        var ended = SeasonStats.Of(card, matches, Season(9), Now);
        Assert.Equal((4, 3, 75, 1), (ended.Matches, ended.Wins, ended.WinRate, ended.KillDeath));
        Assert.Equal((60 * 20 + 100 * 30) / 50.0, ended.Adr); // By rounds, without the matches it isn't known of.
        Assert.Equal(("WWWL", 3, 3), (ended.Recent, ended.LongestStreak, ended.CurrentStreak));
        Assert.Equal([("de_mirage", 2, 1), ("de_nuke", 2, 2)], ended.Maps.OrderBy(map => map.Name).Select(map => (map.Name, map.Matches, map.Wins)));
        // The Elo it ended with, and its own days only.
        Assert.Equal((1760, GameStats.FaceitLevel(1760), 2), (ended.Elo, ended.Level, ended.EloHistory.Count));
        Assert.Equal((1600, 8, 1), (SeasonStats.Of(card, [], Season(10), Now).Elo, SeasonStats.Of(card, [], Season(10), Now).Level, SeasonStats.Of(card, [], Season(10), Now).EloHistory.Count));
        Assert.Null(SeasonStats.Of(card, matches, Season(8), Now).Elo);
        Assert.Equal(new SeasonBefore(9, 4, 75, 1, 84, 1760), SeasonStats.Before(card, matches, Season(9), Now));
        Assert.Null(SeasonStats.Before(card, [], Season(9), Now));
    }

    [Fact]
    public void AnswersOfFaceitAreReadCarefully()
    {
        using var answer = JsonDocument.Parse("""
            {"items":[
                {"stats":{"Match Id":"1-a","Match Finished At":1765300000123,"Result":"1","Map":"de_nuke","Score":"7 / 13","Kills":"20","Deaths":"10","Assists":"5","K/D Ratio":"2","ADR":"98.4","Headshots %":"55","Rounds":"20","Game Mode":"5v5"}},
                {"stats":{"Match Id":"1-b","Match Finished At":1765200000000,"Result":"0","Score":"13 / 11","Game Mode":"5v5"}},
                {"stats":{"Match Id":"1-c","Match Finished At":1765100000000,"Result":"1","Game Mode":"2v2"}},
                {"stats":{"Match Id":"1-d","Result":"1"}}, {}
            ]}
            """);
        var page = GameStatsDirectory.ParseFaceitMatches(Kai, KaiSteam, answer.RootElement);
        Assert.Equal(["1-a", "1-b"], page.Matches.Select(match => match.MatchId));
        Assert.Equal(new FaceitMatch(Kai, KaiSteam, "1-a", 1, DateTimeOffset.FromUnixTimeSeconds(1765300000), true, "de_nuke", 20, 10, 5, 2, 98.4, 55, 20, 13, 7), page.Matches[0]);
        Assert.Equal((11, 13, null), (page.Matches[1].OurScore, page.Matches[1].TheirScore, page.Matches[1].Adr));
        // A match that isn't kept still tells how far the page goes.
        Assert.Equal((false, 1765300000, 1765100000), (page.Full, page.NewestAt!.Value.ToUnixTimeSeconds(), page.OldestAt!.Value.ToUnixTimeSeconds()));
        using var other = JsonDocument.Parse("""{"errors":[]}""");
        Assert.Empty(GameStatsDirectory.ParseFaceitMatches(Kai, KaiSteam, other.RootElement).Matches);
    }

    [Fact]
    public async Task MatchesAreReadLittleByLittleAndOnlyOnce()
    {
        using var fixture = await Fixture.CreateAsync();
        await fixture.PlayAsync(Kai, KaiSteam, "f-kai", 450);
        await fixture.PlayAsync(Mira, MiraSteam, "f-mira", 30);

        // Both get their newest page before Kai's older ones, and no more calls than allowed.
        Assert.Equal(3, await fixture.ReadAsync(3));
        Assert.Equal(["f-kai", "f-mira", "f-kai"], fixture.Faceit.Asked.Select(ask => ask.FaceitId));
        Assert.Equal((false, true), (await fixture.WholeAsync(Kai), await fixture.WholeAsync(Mira)));
        var choice = (await fixture.PageAsync(Kai, "8")).Season!;
        Assert.True(choice.Reading);
        Assert.NotNull(choice.ReadFrom);

        await fixture.ReadAsync(20);
        Assert.True(await fixture.WholeAsync(Kai));
        Assert.Equal((450, 30), (await fixture.SavedAsync(Kai), await fixture.SavedAsync(Mira)));
        int calls = fixture.Faceit.Asked.Count;
        Assert.InRange(calls, 6, 7);
        Assert.Equal(0, await fixture.ReadAsync(20));

        // One more match is one more call that starts at the last known one.
        await fixture.PlayAsync(Kai, KaiSteam, "f-kai", 451);
        Assert.Equal(1, await fixture.ReadAsync(20));
        Assert.Equal((calls + 1, 451), (fixture.Faceit.Asked.Count, await fixture.SavedAsync(Kai)));
        Assert.NotNull(fixture.Faceit.Asked[^1].From);

        // An error stops the run and loses nothing.
        fixture.Clock.Advance(TimeSpan.FromDays(2));
        fixture.Faceit.Fail = true;
        Assert.Equal(1, await fixture.ReadAsync(20));
        Assert.Equal(451, await fixture.SavedAsync(Kai));
        fixture.Faceit.Fail = false;

        // Another FACEIT account on the same Steam account starts anew, and without sharing nothing stays.
        await fixture.PlayAsync(Kai, KaiSteam, "f-new", 5);
        await fixture.ReadAsync(20);
        Assert.Equal(5, await fixture.SavedAsync(Kai));
        await fixture.StopSharingAsync(Kai);
        Assert.Equal((0, 30), (await fixture.SavedAsync(Kai), await fixture.SavedAsync(Mira)));
        Assert.Empty(await fixture.Store.ListFaceitReadingsAsync([Kai]));
        await fixture.Store.SaveFaceitMatchesAsync([Match(Kai, KaiSteam, Now)]);
        Assert.Equal(0, await fixture.SavedAsync(Kai));
        await fixture.UnlinkAsync(Mira, MiraSteam);
        Assert.Equal(0, await fixture.SavedAsync(Mira));
        Assert.Empty(await fixture.Store.ListFaceitReadingsAsync([Mira]));
    }

    [Fact]
    public async Task APageOpensWithThisSeasonOnceItHasEnoughMatches()
    {
        using var fixture = await Fixture.CreateAsync();
        // One match every eleven hours: a week after its start season 10 has more than ten.
        await fixture.PlayAsync(Kai, KaiSteam, "f-kai", 700);
        await fixture.ReadAsync(20);
        var page = await fixture.PageAsync(Kai, null);
        Assert.Equal((10, 10, false), (page.Season!.Current, page.Season.Chosen, page.Season.Reading));
        Assert.Equal([10, 9, 8], page.Season.Seasons.Select(season => season.Number).Take(3));
        var card = page.Cards.Single();
        Assert.Equal((false, page.Season.Seasons[0].Matches, 9), (card.AllTime, card.Games, card.Before!.Season));
        Assert.All(page.Matches, match => Assert.True(FaceitSeasons.Has(Season(10), match.StartedAt)));

        var all = await fixture.PageAsync(Kai, "all");
        Assert.Equal((null, true, 700, null), (all.Season!.Chosen, all.Cards.Single().AllTime, all.Cards.Single().Games, all.Cards.Single().Before));
        // A season nobody played stays open and says so; one that doesn't exist opens the usual page.
        var first = await fixture.PageAsync(Kai, "1");
        Assert.Equal((1, StatCardState.NoMatches), (first.Season!.Chosen, first.Cards.Single().State));
        Assert.Equal(10, (await fixture.PageAsync(Kai, "99")).Season!.Chosen);

        // Right after the start there are too few, so all time opens.
        using var early = await Fixture.CreateAsync(Season(10).StartsAt.AddHours(20));
        await early.PlayAsync(Kai, KaiSteam, "f-kai", 700);
        await early.ReadAsync(20);
        var opened = (await early.PageAsync(Kai, null)).Season!;
        Assert.Equal((10, null), (opened.Current, opened.Chosen));
    }

    private sealed class Fixture : IDisposable
    {
        private SqliteTestDatabase database = null!;
        private ServiceProvider application = null!;
        public required LiveTests.MutableClock Clock { get; init; }
        public FakeFaceit Faceit { get; } = new();
        public IGameStatsStore Store => database.Services.GetRequiredService<IGameStatsStore>();

        public static async Task<Fixture> CreateAsync(DateTimeOffset? now = null)
        {
            var fixture = new Fixture { Clock = new(now ?? Now), database = await SqliteTestDatabase.CreateAsync() };
            var storage = fixture.database.Services;
            fixture.application = new ServiceCollection().AddLogging()
                .AddSingleton(storage.GetRequiredService<HappyMix.Application.Abstractions.Guilds.IAccountLinkStore>()).AddSingleton(storage.GetRequiredService<IPlayerGameStore>()).AddSingleton(storage.GetRequiredService<IGameStatsStore>())
                .AddSingleton(storage.GetRequiredService<IGameFeatureStore>()).AddSingleton(storage.GetRequiredService<IRiotAccountStore>())
                .AddSingleton<HappyMix.Application.Abstractions.IClock>(fixture.Clock).AddSingleton<ISteamDirectory>(new PlayerGameTests.FakeSteam())
                .AddSingleton<IGameStatsDirectory>(fixture.Faceit).AddSingleton<IRiotDirectory>(new LolStatsTests.FakeRiot())
                .AddApplication().BuildServiceProvider();
            return fixture;
        }

        /// <summary>Someone shares their stats and has this many matches on FACEIT, the last one an hour ago.</summary>
        public async Task PlayAsync(ulong user, string steam, string faceitId, int matches)
        {
            await database.Services.GetRequiredService<IPlayerGameStore>().SaveSteamAsync(new(user, steam, true, Now, null));
            await Store.SetSharingAsync(user, true, Now);
            await Store.SaveCachedAsync(new CachedStats(user, StatsGame.Cs2, StatsStatus.Ok, JsonSerializer.Serialize(Card(faceitId, matches), GameStats.Json), Clock.UtcNow) { SteamId = steam });
            var last = Clock.UtcNow.AddHours(-1);
            // Older ones stay where they are when there is one more.
            Faceit.Played[faceitId] = Faceit.Played.TryGetValue(faceitId, out var known)
                ? [.. Enumerable.Range(1, matches - known.Count).Select(number => Match(user, steam, last.AddMinutes(number))), .. known]
                : [.. Enumerable.Range(0, matches).Select(number => Match(user, steam, last.AddHours(-11 * number), number % 2 == 0))];
        }

        public async Task<int> ReadAsync(int calls) => (await application.GetRequiredService<ISender>().Send(new ReadFaceitMatchesCommand(calls))).Value;
        public async Task StopSharingAsync(ulong user) => await application.GetRequiredService<ISender>().Send(new SetStatsSharingCommand(user, false));
        public Task UnlinkAsync(ulong user, string steam) => database.Services.GetRequiredService<IPlayerGameStore>().RemoveSteamAccountAsync(user, steam);
        public async Task<bool> WholeAsync(ulong user) => (await Store.ListFaceitReadingsAsync([user])).Single().Whole;
        public async Task<int> SavedAsync(ulong user) => (await Store.ListFaceitMatchesAsync([user], DateTimeOffset.UnixEpoch, DateTimeOffset.MaxValue)).Count;

        public async Task<MyStatsPage> PageAsync(ulong user, string? season) =>
            (await application.GetRequiredService<ISender>().Send(new GetMyStatsPagesQuery(user, season))).Value.Games.Single(page => page.Game == StatsGame.Cs2);

        public void Dispose()
        {
            application?.Dispose();
            database?.Dispose();
        }
    }

    /// <summary>FACEIT's matches per player: a hundred at most in one answer, between two times.</summary>
    private sealed class FakeFaceit : IGameStatsDirectory
    {
        public Dictionary<string, List<FaceitMatch>> Played { get; } = [];
        public List<(string FaceitId, DateTimeOffset? From, DateTimeOffset? Until)> Asked { get; } = [];
        public bool Fail { get; set; }
        public bool Cs2Enabled => true;

        public Task<StatsFetch<FaceitMatchPage>> GetFaceitMatchesAsync(ulong userId, string steamId64, string faceitId, DateTimeOffset? from, DateTimeOffset? until, CancellationToken cancellationToken)
        {
            Asked.Add((faceitId, from, until));
            if (Fail)
                return Task.FromResult(new StatsFetch<FaceitMatchPage>(StatsStatus.Error, null));
            var page = Played[faceitId].Where(match => (from is null || match.FinishedAt >= from) && (until is null || match.FinishedAt <= until)).Take(100).ToArray();
            return Task.FromResult(new StatsFetch<FaceitMatchPage>(StatsStatus.Ok, new FaceitMatchPage(page, page.Length == 100, page.FirstOrDefault()?.FinishedAt, page.LastOrDefault()?.FinishedAt)));
        }

        public Task<StatsFetch<DotaProfile>> GetDotaAsync(string steamId64, CancellationToken cancellationToken) => Task.FromResult(new StatsFetch<DotaProfile>(StatsStatus.NoAccount, null));
        public Task<StatsFetch<Cs2Profile>> GetCs2Async(string steamId64, CancellationToken cancellationToken) => Task.FromResult(new StatsFetch<Cs2Profile>(StatsStatus.Error, null));
        public Task<StatsFetch<IReadOnlyList<PlayerMatch>>> GetMatchesAsync(ulong userId, StatsGame game, string steamId64, IReadOnlySet<string> known, CancellationToken cancellationToken) =>
            Task.FromResult(new StatsFetch<IReadOnlyList<PlayerMatch>>(StatsStatus.Ok, []));
    }
}
