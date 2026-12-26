using HappyMix.Application.Guilds;
using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Activity;
using HappyMix.Application.Home;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class ProfileTests
{
    private static async Task<T> GetAsync<T>(HttpClient client, string path) => (await client.GetFromJsonAsync<T>(Base + path, ApiJson.Options))!;

    private static async Task<HttpStatusCode> PutAsync(HttpClient client, string path, object body) => (await client.PutAsJsonAsync(Base + path, body, ApiJson.Options)).StatusCode;

    [Fact]
    public async Task OthersSeeTheDayOfABirthdayAndNotItsYearOrAnythingPrivate()
    {
        await using var fixture = await CreateAsync();
        var (viewer, owner) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await PutAsync(owner, "me/birthday", new BirthdayInput(2, 30, null)));
        Assert.Equal(HttpStatusCode.NoContent, await PutAsync(owner, "me/birthday", new BirthdayInput(2, 29, 1996)));

        var seen = await GetAsync<MemberProfilePage>(viewer, $"members/{Organizer}/profile");
        Assert.Equal((2, 29, null), (seen.Birthday!.Month, seen.Birthday.Day, seen.Birthday.Year));
        Assert.InRange(seen.Birthday.InDays, 0, 365);
        Assert.Null(seen.Mine);
        var own = await GetAsync<MemberProfilePage>(owner, $"members/{Organizer}/profile");
        Assert.Equal(1996, own.Birthday!.Year);
        Assert.NotNull(own.Mine);

        await owner.DeleteAsync(Base + "me/birthday");
        Assert.Null((await GetAsync<MemberProfilePage>(viewer, $"members/{Organizer}/profile")).Birthday);
        Assert.Equal(HttpStatusCode.NotFound, (await viewer.GetAsync(Base + $"members/{Outsider}/profile")).StatusCode);
    }

    [Fact]
    public async Task NoticesAreSavedAndTheWatchListIsOnlyOnesOwn()
    {
        await using var fixture = await CreateAsync();
        var (viewer, owner) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer));
        Assert.Equal(HttpStatusCode.NoContent, await PutAsync(owner, "me/birthday-alerts", new BirthdayAlertsInput([7, 0, 7])));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await PutAsync(owner, "me/birthday-alerts", new BirthdayAlertsInput([366])));
        Assert.Equal(HttpStatusCode.NoContent, await PutAsync(owner, "me/episode-notices", new EpisodeNoticesInput(PersonalEpisodeMode.DmAndBell)));
        var mine = (await GetAsync<MemberProfilePage>(owner, $"members/{Organizer}/profile")).Mine!;
        Assert.Equal([0, 7], mine.BirthdayAlerts);
        Assert.Equal(PersonalEpisodeMode.DmAndBell, mine.EpisodeNotices);

        string list = $"groups/{mine.WatchlistId}/watchlist";
        Assert.True((await owner.PostAsJsonAsync(Base + list, new NewWatchTitle("series", null, null, null, "Dark"), ApiJson.Options)).IsSuccessStatusCode);
        Assert.Equal("Dark", Assert.Single((await GetAsync<GroupWatchlist>(owner, list)).Titles).Title);
        Assert.Equal(HttpStatusCode.NotFound, (await viewer.GetAsync(Base + list)).StatusCode);
    }

    [Fact]
    public async Task ActivityIsOnesOwnWithAPlaceAmongMembers()
    {
        await using var fixture = await CreateAsync();
        var store = fixture.Services.GetRequiredService<IActivityStore>();
        var now = DateTimeOffset.UtcNow;
        await store.AddMessageAsync(Server, Member, 50, now);
        // A channel this person can't see is counted and not named.
        await store.AddMessageAsync(Server, Member, 999, now);
        for (int index = 0; index < 3; index++)
            await store.AddMessageAsync(Server, Organizer, 50, now);

        var mine = await GetAsync<MyActivity>(await fixture.SignInAsync(Member), "me/activity?days=7");
        Assert.Equal((2, 2, null), (mine.Messages, mine.MessagePlace, mine.VoicePlace));
        Assert.Equal(new MyChannel("general", false, 0, 1), Assert.Single(mine.Channels));
        // The places on the leaderboard are on everyone's page.
        var ranking = Assert.Single((await GetAsync<MemberProfilePage>(await fixture.SignInAsync(Organizer), $"members/{Member}/profile")).Rankings);
        Assert.Equal((LeaderboardKind.Messages, new ProfilePlace(2, 2, 0)), (ranking.Kind, ranking.AllTime));
        Assert.Equal(1, (await GetAsync<MyActivity>(await fixture.SignInAsync(Organizer), "me/activity")).MessagePlace);
    }

    [Fact]
    public async Task ARequestIsApprovedByTheOtherAccountWithItsToken()
    {
        await using var fixture = await CreateAsync();
        var main = await fixture.SignInAsync(Organizer);
        var made = (await (await main.PostAsync(Base + "me/accounts/requests", null)).Content.ReadFromJsonAsync<NewAccountRequest>(ApiJson.Options))!;
        string request = Base + $"me/accounts/requests/{made.Id}/";

        // The account that made it is told to switch, by a code the page knows.
        var same = await main.PostAsJsonAsync(request + "preview", new AccountRequestToken(made.Token), ApiJson.Options);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, same.StatusCode);
        Assert.Contains("Link.SameAccount", await same.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        var other = await fixture.SignInAsync(Member);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await other.PostAsJsonAsync(request + "preview", new AccountRequestToken("guess"), ApiJson.Options)).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await other.PostAsJsonAsync(request + "approve", new ApproveAccountRequest("guess"), ApiJson.Options)).StatusCode);
        var preview = (await (await other.PostAsJsonAsync(request + "preview", new AccountRequestToken(made.Token), ApiJson.Options)).Content.ReadFromJsonAsync<LinkPreview>(ApiJson.Options))!;
        Assert.Equal((Organizer, Member), (preview.PrimaryId, preview.AlternateId));
        Assert.True((await other.PostAsJsonAsync(request + "approve", new ApproveAccountRequest(made.Token, Acknowledge: true), ApiJson.Options)).IsSuccessStatusCode);
        Assert.Equal(Member, Assert.Single((await GetAsync<MyAccounts>(main, "me/accounts")).Alternates).AlternateId);
    }

    [Fact]
    public async Task AccountsAreUnlinkedByTheirOwnerOnly()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Organizer);
        var made = (await (await client.PostAsync(Base + "me/accounts/requests", null)).Content.ReadFromJsonAsync<NewAccountRequest>(ApiJson.Options))!;
        Assert.NotEmpty(made.Token);
        Assert.Equal(made.Id, Assert.Single((await GetAsync<MyAccounts>(client, "me/accounts")).Requests).Id);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(Base + $"me/accounts/requests/{made.Id}")).StatusCode);

        var admin = await fixture.SignInAsync(Admin);
        Assert.True((await admin.PostAsJsonAsync(Base + "account-links", new LinkAccounts(Organizer, Owner, Acknowledge: true), ApiJson.Options)).IsSuccessStatusCode);
        Assert.Equal(Owner, Assert.Single((await GetAsync<MyAccounts>(client, "me/accounts")).Alternates).AlternateId);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await (await fixture.SignInAsync(Member)).DeleteAsync(Base + $"me/accounts/{Owner}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(Base + $"me/accounts/{Owner}/unlink")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.DeleteAsync(Base + $"me/accounts/{Owner}")).StatusCode);
        Assert.Empty((await GetAsync<MyAccounts>(client, "me/accounts")).Alternates);
    }
}
