using System.Text.Json;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Bot.Web;
using HappyMix.Domain.Esports;
using HappyMix.Infrastructure.PandaScore;
using HappyMix.Infrastructure.Stats;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Players;

/// <summary>Picture file checks, muted voice time, a Dota 2 card's last games and a team's esports series.</summary>
public sealed class PicturesMutedAndEsportsTests
{
    [Theory]
    [InlineData("team.png", true)]
    [InlineData("Team.JPG", true)]
    [InlineData("photo.jpeg", true)]
    [InlineData("crop.webp", true)]
    [InlineData("anim.gif", false)]
    [InlineData("picture.png.exe", false)]
    [InlineData("noextension", false)]
    [InlineData(null, false)]
    public void OnlyPngJpegAndWebpFileNamesAreTaken(string? name, bool allowed) =>
        Assert.Equal(allowed, DashboardController.ImageNameAllowed(name));

    [Fact]
    public async Task MutedTimeIsPartOfAMembersTotalsAndSplitByDay()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IActivityStore>();
        var late = new DateTimeOffset(2026, 12, 1, 23, 50, 0, TimeSpan.Zero);
        await store.AddVoiceAsync(1, 10, 100, late, late.AddMinutes(30));
        await store.AddMutedAsync(1, 10, 100, late, late.AddMinutes(20));
        await store.AddMutedAsync(1, 11, 100, late, late.AddMinutes(5));

        var member = Assert.Single(await store.MembersAsync(1, null), total => total.Id == 10);
        Assert.Equal((1800L, 1200L), (member.VoiceSeconds, member.MutedSeconds));
        // Only the second day: 10 of the 20 muted minutes were after midnight.
        var since = new DateTimeOffset(2026, 12, 2, 0, 0, 0, TimeSpan.Zero);
        Assert.Equal(600L, Assert.Single(await store.MembersAsync(1, since), total => total.Id == 10).MutedSeconds);
        Assert.Equal(1200L, Assert.Single(await store.MemberChannelsAsync(1, 10, null)).MutedSeconds);
        Assert.All(await store.ChannelsAsync(1, null), channel => Assert.Equal(0, channel.MutedSeconds));
    }

    [Fact]
    public void DotaGamesAreSortedByKind()
    {
        using var matches = JsonDocument.Parse("""
            [{"match_id":1,"start_time":1000,"player_slot":1,"radiant_win":true,"lobby_type":7,"game_mode":22,"hero_id":0,"kills":5,"deaths":1,"assists":7,"gold_per_min":500,"xp_per_min":600,"duration":2400,"party_size":2},
             {"match_id":2,"start_time":3000,"player_slot":130,"radiant_win":true,"lobby_type":0,"game_mode":23},
             {"match_id":3,"start_time":2000,"player_slot":130,"radiant_win":false,"lobby_type":0,"game_mode":22},
             {"match_id":4,"start_time":500,"player_slot":1,"radiant_win":true,"lobby_type":1,"game_mode":18},
             {"start_time":400}]
            """);
        var games = GameStatsDirectory.ParseGames(matches.RootElement, new Dictionary<int, (string, string?)>());
        Assert.Equal([2L, 3L, 1L, 4L], games.Select(game => game.MatchId));
        Assert.Equal(["turbo", "normal", "ranked", "other"], games.Select(game => game.Kind));
        Assert.Equal([false, true, true, true], games.Select(game => game.Won));
        var ranked = games[2];
        Assert.Equal(("all_pick", true, 2400, 500), (ranked.Mode, ranked.Party, ranked.DurationSeconds, ranked.Gpm));
        Assert.Equal("ability_draft", games[3].Mode);
    }

    [Fact]
    public void TeamSeriesKeepMapsRoundsAndTournament()
    {
        using var match = JsonDocument.Parse("""
            {"id":77,"name":"A vs B","status":"finished","begin_at":"2026-12-01T15:00:00Z","end_at":"2026-12-01T18:00:00Z","number_of_games":3,
             "winner_id":1,"league":{"name":"ESL"},"serie":{"full_name":"Pro League 2026"},"tournament":{"id":9,"name":"Playoffs","tier":"s"},
             "opponents":[{"opponent":{"id":1,"name":"Alpha","acronym":"A","image_url":"https://x/a.png"}},{"opponent":{"id":2,"name":"Beta"}}],
             "results":[{"team_id":1,"score":2},{"team_id":2,"score":1}],
             "games":[{"id":12,"position":2,"status":"finished","complete":true,"length":2100,"winner":{"id":2}},
                      {"id":11,"position":1,"status":"finished","complete":true,"length":2400,"winner":{"id":1}}]}
            """);
        var series = PandaScoreTeamHistory.Match(match.RootElement, Esport.CounterStrike2)!;
        Assert.Equal((3, "Pro League 2026", "s", "Playoffs", 9L), (series.BestOf, series.SerieName, series.Tier, series.TournamentName, series.TournamentId));
        Assert.Equal("https://x/a.png", series.Opponents.First().ImageUrl);
        Assert.Equal([11L, 12L], series.Games.Select(game => game.Id));
        Assert.Equal(2400, series.Games.First().LengthSeconds);

        using var details = JsonDocument.Parse("""
            [{"id":11,"position":1,"status":"finished","complete":true,"map":{"name":"Mirage"},"winner":{"id":1},
              "rounds_score":[{"team_id":1,"score":13},{"team_id":2,"score":9}]}]
            """);
        using var past = JsonDocument.Parse("""
            [{"id":1,"status":"canceled","winner_id":null,"opponents":[],"results":[{"team_id":1,"score":0},{"team_id":2,"score":0}]},
             {"id":2,"status":"finished","winner_id":2,"end_at":"2026-12-01T18:00:00Z"},
             {"id":3,"status":"finished","winner_id":null,"end_at":"2026-12-02T18:00:00Z"},
             {"id":4,"status":"not_started","scheduled_at":"2026-12-09T18:00:00Z"}]
            """);
        var all = PandaScoreTeamHistory.Matches(past.RootElement, Esport.CounterStrike2).ToArray();
        Assert.Equal([2L], PandaScoreTeamHistory.Played(all).Select(item => item.Id));
        Assert.Equal(new DateTimeOffset(2026, 12, 9, 18, 0, 0, TimeSpan.Zero), all.Single(item => item.Id == 4).BeginAt);

        // Details add the map and rounds to the list's maps; a map without details keeps its winner and length.
        var merged = PandaScoreTeamHistory.WithMaps(series.Games, PandaScoreTeamHistory.ParseGames(details.RootElement));
        Assert.Equal([("Mirage", 2400), ((string?)null, 2100)], merged.Select(game => (game.Map, game.LengthSeconds!.Value)));
        Assert.Equal(13, merged[0].Rounds.Single(round => round.TeamId == 1).Score);
        // csgo/games/{id} answers with one game, not a list.
        using var single = JsonDocument.Parse("""{"id":12,"position":2,"status":"finished","map":{"name":"Nuke"},"winner":{"id":2}}""");
        Assert.Equal("Nuke", Assert.Single(PandaScoreTeamHistory.ParseGames(single.RootElement)).Map);

        var map = Assert.Single(PandaScoreTeamHistory.ParseGames(details.RootElement));
        Assert.Equal(("Mirage", 13, 9), (map.Map, map.Rounds.Single(round => round.TeamId == 1).Score, map.Rounds.Single(round => round.TeamId == 2).Score));
    }
}
