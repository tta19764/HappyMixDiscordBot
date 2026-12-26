using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Anime;
using static HappyMix.Application.Tests.Anime.FakeSeasons;

namespace HappyMix.Application.Tests.Anime;

public sealed class AnimeRulesTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 26, 12, 0, 0, TimeSpan.Zero);

    private static AnimeNow At(AnimeTitle title, params AnimeEpisode[] episodes) => Assert.Single(AnimeRules.At(Now, [title], episodes));
    private static AnimeEpisode Episode(int number, double hours) => new("1", number, Now.AddHours(hours));

    [Theory]
    [InlineData("2026-01-01T00:00:00Z", SeasonName.Winter, 2026, SeasonName.Spring, 2026)]
    [InlineData("2026-06-30T23:59:00Z", SeasonName.Spring, 2026, SeasonName.Summer, 2026)]
    [InlineData("2026-09-30T00:00:00Z", SeasonName.Summer, 2026, SeasonName.Autumn, 2026)]
    [InlineData("2026-12-26T00:00:00Z", SeasonName.Autumn, 2026, SeasonName.Winter, 2027)]
    public void SeasonsFollowTheQuartersOfTheYear(string at, SeasonName name, int year, SeasonName next, int nextYear)
    {
        var season = AnimeRules.SeasonOf(DateTimeOffset.Parse(at, System.Globalization.CultureInfo.InvariantCulture));
        Assert.Equal(new AnimeSeason(name, year), season);
        Assert.Equal(new AnimeSeason(next, nextYear), AnimeRules.After(season));
    }

    [Fact]
    public void AnEpisodeThatWasNextIsOutOnceItsTimeComes()
    {
        var title = Title("1", next: 9, nextAt: Now.AddMinutes(-5));
        var now = At(title, Episode(10, 168));
        Assert.Equal((9, 10), (now.Out, now.Next!.Number));
        // The schedule doesn't reach the one after it.
        now = At(title);
        Assert.Equal((9, null), (now.Out, now.Next));
    }

    [Fact]
    public void TheNextEpisodeTellsHowManyAreOut()
    {
        Assert.Equal(8, At(Title("1", next: 9, nextAt: Now.AddHours(3))).Out);
        Assert.Equal((AnimeState.Coming, 0), Of(At(Title("1", AnimeState.Coming, next: 1, nextAt: Now.AddHours(3)))));
        Assert.Equal((AnimeState.Airing, 1), Of(At(Title("1", AnimeState.Coming, next: 1, nextAt: Now.AddHours(-3)))));
        // Nobody tells: that isn't zero.
        Assert.Equal((AnimeState.Airing, null), Of(At(Title("1"))));
    }

    [Fact]
    public void TheLastEpisodeEndsAShow()
    {
        Assert.Equal((AnimeState.Finished, 12), Of(At(Title("1"), Episode(12, -1))));
        Assert.Equal((AnimeState.Finished, 12), Of(At(Title("1", AnimeState.Finished))));
        // Without a known length it goes on.
        Assert.Equal((AnimeState.Airing, 12), Of(At(Title("1", episodes: null), Episode(12, -1))));
    }

    [Fact]
    public void ATitleOfTwoAnswersIsShownOnceAsTheNewestTellsIt()
    {
        var older = new AnimeSnapshot(new([Title("1", episodes: null), Title("2", popularity: 5)], []), Now.AddHours(-5), false);
        var newer = new AnimeSnapshot(new([Title("1")], []), Now, false);
        var merged = AnimeRules.Merge(older, new AnimeSnapshot(null, null, true), newer);
        Assert.Equal(["2", "1"], merged.Select(title => title.Id));
        Assert.Equal(12, merged[1].Episodes);
    }

    private static (AnimeState State, int? Out) Of(AnimeNow now) => (now.State, now.Out);
}
