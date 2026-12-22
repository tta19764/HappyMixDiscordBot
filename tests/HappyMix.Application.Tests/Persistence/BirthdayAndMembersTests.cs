using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Bot.Services;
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
}
