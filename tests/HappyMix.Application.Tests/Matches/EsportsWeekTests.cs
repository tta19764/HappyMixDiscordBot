using HappyMix.Application.Esports;
using HappyMix.Bot.Services;
using HappyMix.Domain.Esports;

namespace HappyMix.Application.Tests.Matches;

/// <summary>The server's esports week: where it starts and how the weekly post reads.</summary>
public sealed class EsportsWeekTests
{
    [Theory]
    [InlineData("2026-11-29", DayOfWeek.Monday, "2026-11-23")] // Sunday belongs to the week that began on Monday
    [InlineData("2026-11-30", DayOfWeek.Monday, "2026-11-30")]
    [InlineData("2026-11-29", DayOfWeek.Sunday, "2026-11-29")]
    [InlineData("2026-12-03", DayOfWeek.Friday, "2026-11-27")]
    public void TheWeekStartsOnTheChosenDay(string day, DayOfWeek first, string start) =>
        Assert.Equal(DateOnly.Parse(start, System.Globalization.CultureInfo.InvariantCulture),
            EsportsWeeks.StartOf(DateOnly.Parse(day, System.Globalization.CultureInfo.InvariantCulture), first));

    [Fact]
    public void TheWeeklyPostListsMatchesByDayWithScoresOfFinishedOnes()
    {
        var start = new DateOnly(2026, 11, 30);
        EsportsMatch Match(long id, int day, string status, int a = 0, int b = 0) => new(id, "A vs B",
            new DateTimeOffset(2026, 11, 30, 17, 0, 0, TimeSpan.Zero).AddDays(day), status, "PGL Wallachia", "Playoffs",
            [new EsportsOpponent(1, "Team Spirit"), new EsportsOpponent(2, "NAVI")], status == "not_started" ? [] : [new EsportsTeamResult(1, a), new EsportsTeamResult(2, b)],
            [], null, Game: Esport.Dota2);
        var week = new EsportsWeek(start, "UTC", [Match(1, 0, "finished", 2, 1), Match(2, 1, "not_started"), Match(3, 1, "running", 1, 0)]);
        var embed = DiscordEsportsWeekPublisher.Build(Esport.Dota2, week, "en");
        Assert.Equal("Dota 2 matches this week · 30 Nov–6 Dec", embed.Title);
        Assert.Contains("**Monday 30 November**", embed.Description, StringComparison.Ordinal);
        Assert.Contains("**Team Spirit** vs **NAVI** · 2:1 · PGL Wallachia", embed.Description, StringComparison.Ordinal);
        Assert.Contains("1:0 · Live", embed.Description, StringComparison.Ordinal);
        Assert.Empty(week.For(Esport.CounterStrike2));
    }

    [Fact]
    public void TheWeeklyPostGoesToItsChannelThenTheGameChannelThenTheServerChannel()
    {
        var preferences = new HappyMix.Application.Abstractions.Guilds.GuildEsportsPreferences(Dota2ChannelId: 20);
        Assert.Equal(20UL, preferences.WeeklyChannelFor(Esport.Dota2, 10));
        Assert.Equal(10UL, preferences.WeeklyChannelFor(Esport.CounterStrike2, 10));
        Assert.Null(preferences.WeeklyChannelFor(Esport.CounterStrike2, 0));
        Assert.Equal(30UL, (preferences with { WeeklyChannelId = 30 }).WeeklyChannelFor(Esport.Dota2, 10));
        Assert.False((preferences with { WeeklyDota2 = false }).WeeklyFor(Esport.Dota2));
    }

    [Fact]
    public void SettingsSavedBeforeTheWeeklyOptionsKeepTheirDefaults()
    {
        var old = System.Text.Json.JsonSerializer.Deserialize<HappyMix.Application.Abstractions.Guilds.GuildEsportsPreferences>(
            """{"WeeklyPost":true,"WeekStart":1}""")!;
        Assert.Equal((10, true, true, (ulong?)null), (old.WeeklyHour, old.WeeklyCounterStrike, old.WeeklyDota2, old.WeeklyChannelId));
    }

    [Fact]
    public void ATeamsWeekHasOnlyItsOwnMatchesNotItsAcademyTeams()
    {
        static EsportsMatch Match(long id, long team, long other) => new(id, "m", null, "not_started", "L", "T",
            [new EsportsOpponent(team, "t" + team), new EsportsOpponent(other, "t" + other)], [], [], null);
        var week = new EsportsWeek(new DateOnly(2026, 12, 7), "UTC", [Match(1, 10, 99), Match(2, 11, 98), Match(3, 10, 11)]);
        Assert.Equal([1L, 3L], week.For(Esport.CounterStrike2, 10).Select(match => match.Id));
        Assert.Equal([2L, 3L], week.For(Esport.CounterStrike2, 11).Select(match => match.Id));
        Assert.Equal(3, week.For(Esport.CounterStrike2, null).Count());
        Assert.Empty(week.For(Esport.Dota2, 10));
    }
}
