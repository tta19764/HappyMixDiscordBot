using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Esports;
using HappyMix.Domain.Esports;

namespace HappyMix.Application.Tests.Esports;

/// <summary>Brackets laid out in rounds and parts, from series names or from what each series follows.</summary>
public sealed class BracketLayoutTests
{
    private static readonly EsportsTournament Playoffs = new(1, "Playoffs", "Major", "Major 2026", null, null, "running", "s", null, null, 8) { HasBracket = true };

    private static EsportsBracketMatch Series(long id, string name, params (long Id, bool Loser)[] previous) =>
        new(new EsportsMatch(id, name, null, "not_started", "Major", "Playoffs", [], [], [], null), previous);

    [Fact]
    public void NamedSeriesGoToTheirPartAndRound()
    {
        var layout = BracketLayout.Build(new EsportsBracket(Playoffs,
        [
            Series(1, "Upper bracket semifinal 1: NAVI vs FaZe"),
            Series(2, "Upper bracket semifinal 2: G2 vs Vitality"),
            Series(3, "Upper bracket final: TBD", (1, false), (2, false)),
            Series(4, "Lower bracket final: TBD", (1, true), (2, true)),
            Series(5, "Grand final: TBD", (3, false), (4, false))
        ]));
        Assert.Equal(["upper", "lower", "final"], layout.Select(section => section.Kind));
        Assert.Equal(["Upper bracket semifinal", "Upper bracket final"], layout[0].Columns.Select(column => column.Title));
        Assert.Equal([1L, 2L], layout[0].Columns[0].Matches.Select(match => match.Id));
    }

    [Fact]
    public void UnnamedSeriesAreSortedByWhatTheyFollow()
    {
        var layout = BracketLayout.Build(new EsportsBracket(Playoffs,
        [
            Series(10, "NAVI vs FaZe"), Series(11, "G2 vs Vitality"),
            Series(12, "TBD", (10, false), (11, false)),
            Series(13, "TBD", (10, true), (11, true)),
            Series(14, "TBD", (12, false), (13, false))
        ]));
        Assert.Equal(["upper", "lower", "final"], layout.Select(section => section.Kind));
        Assert.Equal([0, 1], layout[0].Columns.Select(column => column.Round));
        Assert.Null(layout[0].Columns[0].Title);
        Assert.Equal(14, Assert.Single(Assert.Single(layout[2].Columns).Matches).Id);
    }

    [Fact]
    public void EachSeriesSitsBetweenTheTwoItFollowsAndTheThirdPlaceMatchStandsApart()
    {
        // The quarterfinals start in a different order from the one the bracket pairs them in.
        var layout = BracketLayout.Build(new EsportsBracket(Playoffs,
        [
            Series(1, "Quarterfinal 1: G2 vs NIP"), Series(2, "Quarterfinal 2: FUT vs NAVI"),
            Series(3, "Quarterfinal 3: THE ONE vs Vitality"), Series(4, "Quarterfinal 4: FURIA vs Spirit"),
            Series(5, "Semifinal 1: FURIA vs THE ONE", (4, false), (3, false)),
            Series(6, "Semifinal 2: G2 vs NAVI", (1, false), (2, false)),
            Series(7, "3rd place decider: G2 vs THE ONE", (6, true), (5, true)),
            Series(8, "Grand final: NAVI vs FURIA", (5, false), (6, false))
        ]));
        Assert.Equal(["upper", "final", "third"], layout.Select(section => section.Kind));
        Assert.Equal([4L, 3L, 1L, 2L], layout[0].Columns[0].Matches.Select(match => match.Id));
        Assert.Equal([5L, 6L], layout[0].Columns[1].Matches.Select(match => match.Id));
        Assert.Equal(7, Assert.Single(Assert.Single(layout[2].Columns).Matches).Id);
    }

    [Theory]
    [InlineData("Upper bracket quarterfinal 3: A vs B", "Upper bracket quarterfinal")]
    [InlineData("Grand final: A vs B", "Grand final")]
    [InlineData("A vs B", null)]
    public void StageComesFromTheNameBeforeTheColon(string name, string? stage) => Assert.Equal(stage, BracketLayout.Stage(name));
}
