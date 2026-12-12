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

    [Theory]
    [InlineData("Upper bracket quarterfinal 3: A vs B", "Upper bracket quarterfinal")]
    [InlineData("Grand final: A vs B", "Grand final")]
    [InlineData("A vs B", null)]
    public void StageComesFromTheNameBeforeTheColon(string name, string? stage) => Assert.Equal(stage, BracketLayout.Stage(name));
}
