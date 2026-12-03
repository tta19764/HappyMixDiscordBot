using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Bot.Services;
using HappyMix.Bot.Web;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Persistence;

public sealed class BirthdayAndMembersTests
{
    [Theory]
    [InlineData(2, 30, null)]
    [InlineData(13, 1, null)]
    [InlineData(2, 29, 2023)] // not a leap year
    [InlineData(5, 1, 1800)]
    [InlineData(5, 1, 2027)] // future
    public void ImpossibleBirthdaysAreRejected(int month, int day, int? year) => Assert.Null(Birthday.Create(1, month, day, year, 2026));

    [Fact]
    public void NextBirthdayWrapsToNextYearAndLeapDayFallsOnTheLastDayOfFebruary()
    {
        var leap = Birthday.Create(1, 2, 29, null, 2026)!;
        Assert.Equal(new DateOnly(2027, 2, 28), leap.Next(new DateOnly(2026, 12, 3)));
        Assert.Equal(new DateOnly(2026, 12, 3), Birthday.Create(1, 12, 3, 2000, 2026)!.Next(new DateOnly(2026, 12, 3)));
    }

    [Fact]
    public async Task BirthdaysAreSavedReplacedAndRemoved()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IBirthdayStore>();
        await store.SaveAsync(new Birthday(7, 4, 12, 1999));
        await store.SaveAsync(new Birthday(7, 4, 13));
        await store.SaveAsync(new Birthday(8, 1, 1));
        Assert.Equal(new Birthday(7, 4, 13), await store.GetAsync(7));
        Assert.Equal(2, (await store.ListForAsync([7, 8, 9])).Count);
        await store.RemoveAsync(7);
        Assert.Null(await store.GetAsync(7));
    }

    [Fact]
    public void MemberGamesGroupByGameMostWantedFirst()
    {
        var now = DateTimeOffset.UnixEpoch;
        PlayerGame Game(ulong user, string key, string name, GamePreference preference) => new(user, key, name, null, null, preference, false, null, null, now);
        var names = new MemberNames(new Dictionary<ulong, MemberProfile>
        {
            [1] = new(1, "Ann", null, null, true, false), [2] = new(2, "Bob", null, null, true, false), [3] = new(3, "Cid", null, null, true, false)
        }, true);
        var games = new[]
        {
            Game(1, "steam:730", "CS2", GamePreference.Want), Game(2, "steam:730", "CS2", GamePreference.Want), Game(3, "steam:730", "CS2", GamePreference.Wont),
            Game(1, "steam:570", "Dota 2", GamePreference.Want), Game(2, "steam:570", "Dota 2", GamePreference.Can),
            Game(3, "name:chess", "Chess", GamePreference.Wont)
        };

        var wanted = DashboardController.MemberGames(games, names, "want", null);
        Assert.Equal(["CS2", "Dota 2"], wanted.Select(row => row.Name));
        Assert.Equal(["Ann", "Bob"], wanted[0].Want.Select(person => person.DisplayName));
        Assert.Equal("Cid", Assert.Single(wanted[0].Wont).DisplayName);
        Assert.Equal(3, DashboardController.MemberGames(games, names, "all", null).Count);
        Assert.Equal("Dota 2", Assert.Single(DashboardController.MemberGames(games, names, "all", "dota")).Name);
    }
}
