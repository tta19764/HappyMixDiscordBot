using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Coins;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class LooksTests
{
    private static async Task<T> GetAsync<T>(HttpClient client, string path) => (await client.GetFromJsonAsync<T>(Base + path, ApiJson.Options))!;

    [Fact]
    public async Task WhatIsRentedIsWornInTheListOfPeople()
    {
        await using var fixture = await CreateAsync();
        var store = fixture.Services.GetRequiredService<ICoinStore>();
        await store.SaveSettingsAsync(new CoinSettings(Server, true));
        await store.AddAsync(Server, Member, 100, "activity", null, null, DateTimeOffset.UtcNow, false);
        var client = await fixture.SignInAsync(Member);
        Assert.Null((await GetAsync<Person[]>(client, "people")).Single(person => person.Id == Member).Looks);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync(Base + "looks/rentals", new LookInput("frame-gold"), ApiJson.Options)).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await client.PostAsJsonAsync(Base + "looks/rentals", new LookInput("frame-fire"), ApiJson.Options)).StatusCode);
        Assert.Equal(new WornLooks("frame-gold", null, null, null, null, null), (await GetAsync<Person[]>(client, "people")).Single(person => person.Id == Member).Looks);

        var page = await GetAsync<LooksPage>(client, "looks");
        var mine = page.Looks.Single(look => look.Id == "frame-gold").Mine!;
        Assert.Equal((40L, false, true, true), (page.Balance, page.Free, mine.Renews, mine.Worn));
        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync(Base + $"looks/rentals/{mine.Id}", new LookChange(false, false), ApiJson.Options)).StatusCode);
        Assert.Null((await GetAsync<Person[]>(client, "people")).Single(person => person.Id == Member).Looks);
    }

    [Fact]
    public async Task AdministratorsSetPricesAndGivePresents()
    {
        await using var fixture = await CreateAsync();
        await fixture.Services.GetRequiredService<ICoinStore>().SaveSettingsAsync(new CoinSettings(Server, true));
        var admin = await fixture.SignInAsync(Admin);
        Assert.All((await GetAsync<LooksPage>(admin, "looks")).Looks, look => Assert.Equal(0, look.Price));
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsJsonAsync(Base + "looks/manage/badge-paw", new LookPriceInput(5, true), ApiJson.Options)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsJsonAsync(Base + "looks/presents", new LookPresentInput(Member, "name-shine", 7), ApiJson.Options)).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.PostAsJsonAsync(Base + "looks/presents", new LookPresentInput(Outsider, "name-shine", 7), ApiJson.Options)).StatusCode);
        var manage = await GetAsync<LooksForAdmins>(admin, "looks/manage");
        Assert.Equal((5, true), (manage.Looks.Single(look => look.Id == "badge-paw").Price, manage.Looks.Single(look => look.Id == "badge-paw").Hidden));
        var present = Assert.Single(manage.Presents);
        var client = await fixture.SignInAsync(Member);
        var looks = (await GetAsync<LooksPage>(client, "looks")).Looks;
        Assert.DoesNotContain(looks, look => look.Id == "badge-paw");
        Assert.Equal(Admin, looks.Single(look => look.Id == "name-shine").Mine!.GivenBy);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync(Base + $"looks/presents/{present.Id}")).StatusCode);
        Assert.Null((await GetAsync<LooksPage>(client, "looks")).Looks.Single(look => look.Id == "name-shine").Mine);
    }
}
