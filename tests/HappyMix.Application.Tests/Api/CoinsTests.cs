using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Coins;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class CoinsTests
{
    private static async Task<T> GetAsync<T>(HttpClient client, string path) => (await client.GetFromJsonAsync<T>(Base + path, ApiJson.Options))!;

    private static async Task<(ApiFixture Fixture, ICoinStore Store)> StartAsync(long coins = 100)
    {
        var fixture = await CreateAsync();
        var store = fixture.Services.GetRequiredService<ICoinStore>();
        await store.SaveSettingsAsync(new CoinSettings(Server, true));
        await store.SetShopRoleAsync(Server, 60, 20);
        await store.AddAsync(Server, Member, coins, "activity", null, null, DateTimeOffset.UtcNow, false);
        return (fixture, store);
    }

    [Fact]
    public async Task RentingPaysTheFirstHourAndStoppingKeepsThePrice()
    {
        var (fixture, _) = await StartAsync();
        await using var __ = fixture;
        var client = await fixture.SignInAsync(Member);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync(Base + "coins/rentals", new RentInput(60), ApiJson.Options)).StatusCode);
        var page = await GetAsync<CoinsPage>(client, "coins");
        var shelf = Assert.Single(page.Shop);
        Assert.Equal((80, "Captain", 1), (page.Balance, shelf.Name, shelf.Renters));
        Assert.Equal((100, 20, 1), (page.EarnedWeek, page.SpentWeek, page.Place));
        Assert.Equal("Captain", page.History.First(line => line.Kind == "rent").Note);
        // Someone else can't stop it.
        var other = await fixture.SignInAsync(Organizer);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await other.DeleteAsync(Base + $"coins/rentals/{shelf.Mine!.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(Base + $"coins/rentals/{shelf.Mine.Id}")).StatusCode);
        page = await GetAsync<CoinsPage>(client, "coins");
        Assert.Equal((80, (MyRental?)null), (page.Balance, page.Shop[0].Mine));
    }

    [Fact]
    public async Task TheCoinsComeBackWhenTheRoleCannotBeGiven()
    {
        var (fixture, store) = await StartAsync();
        await using var _ = fixture;
        fixture.Discord.GivesRoles = false;
        var client = await fixture.SignInAsync(Member);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await client.PostAsJsonAsync(Base + "coins/rentals", new RentInput(60), ApiJson.Options)).StatusCode);
        Assert.Equal(100, await store.BalanceAsync(Server, Member));
        Assert.Empty(await store.RentalsAsync(Server, true));
        // A role above the bot isn't paid for at all.
        await store.SetShopRoleAsync(Server, 61, 5);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await client.PostAsJsonAsync(Base + "coins/rentals", new RentInput(61), ApiJson.Options)).StatusCode);
        Assert.DoesNotContain(await store.HistoryAsync(Server, Member, null, 50), entry => entry.Amount == -5);
    }

    [Fact]
    public async Task APenaltyTakesNoMoreThanThereIsAndCanBeAppealed()
    {
        var (fixture, _) = await StartAsync(30);
        await using var __ = fixture;
        var admin = await fixture.SignInAsync(Admin);
        var answer = await admin.PostAsJsonAsync(Base + "coins/penalties", new PenaltyInput(Member, 50, " Spam "), ApiJson.Options);
        Assert.Equal(new PenaltyGiven(30, false), await answer.Content.ReadFromJsonAsync<PenaltyGiven>(ApiJson.Options));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.PostAsJsonAsync(Base + "coins/penalties", new PenaltyInput(Outsider, 5, "Spam"), ApiJson.Options)).StatusCode);

        var line = (await GetAsync<CoinsPage>(await fixture.SignInAsync(Member), "coins")).History.First(line => line.Kind == "penalty");
        Assert.Equal((AppealState.Possible, "Spam", (ulong?)Admin), (line.Appeal, line.Note, line.By));
        // The administrator sees it, but can't appeal for the member.
        Assert.Null(Assert.Single((await GetAsync<CoinPenalties>(admin, "coins/penalties")).Penalties).Appeal);
    }

    [Fact]
    public async Task TheBoardRanksTheWeekOrTheBalance()
    {
        var (fixture, store) = await StartAsync(10);
        await using var _ = fixture;
        await store.AddAsync(Server, Admin, 500, "activity", null, null, DateTimeOffset.UtcNow.AddDays(-30), false);
        await store.AddAsync(Server, Outsider, 900, "activity", null, null, DateTimeOffset.UtcNow, false);
        var client = await fixture.SignInAsync(Member);
        Assert.Equal([new CoinPlace(Member, 10)], await GetAsync<CoinPlace[]>(client, "coins/board?period=week"));
        Assert.Equal([new CoinPlace(Admin, 500), new CoinPlace(Member, 10)], await GetAsync<CoinPlace[]>(client, "coins/board?period=all"));
    }

    [Fact]
    public async Task AnOpenBetTellsWhatItWouldPay()
    {
        var (fixture, store) = await StartAsync();
        await using var _ = fixture;
        var now = DateTimeOffset.UtcNow;
        await store.PlaceBetAsync(new CoinBet(0, Server, Member, 0, 7, 1, "Spirit", 10, now, "Spirit vs Liquid", now.AddHours(2)));
        await store.PlaceBetAsync(new CoinBet(0, Server, Admin, 0, 7, 2, "Liquid", 30, now, "Spirit vs Liquid", now.AddHours(2)));
        var bet = Assert.Single((await GetAsync<CoinsPage>(await fixture.SignInAsync(Member), "coins")).Bets);
        Assert.Equal((BetState.Open, 40), (bet.State, bet.Payout));
    }
}
