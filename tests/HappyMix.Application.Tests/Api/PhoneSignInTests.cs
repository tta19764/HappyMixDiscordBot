using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using HappyMix.Api;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Profiles;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class PhoneSignInTests
{
    private const string Verifier = "a-secret-that-only-the-app-knows-0123456789", SignIn = "/api/v1/phone/sign-in";
    private static readonly string Challenge = WebEncoders.Base64UrlEncode(SHA256.HashData(Encoding.UTF8.GetBytes(Verifier)));

    private static async Task<HttpClient> PhoneAsync(ApiFixture fixture, ulong user)
    {
        string code = fixture.Services.GetRequiredService<PhoneSignIns>().CreateCode(user, Challenge);
        var client = await fixture.SignInAsync(null);
        var response = await client.PostAsJsonAsync(SignIn, new { code, verifier = Verifier });
        response.EnsureSuccessStatusCode();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString());
        return client;
    }

    [Fact]
    public async Task ThePhoneReadsAndChangesWithItsTokenUntilItSignsOut()
    {
        await using var fixture = await CreateAsync();
        var phone = await PhoneAsync(fixture, Member);
        Assert.Equal("1", (await phone.GetFromJsonAsync<JsonElement>("/api/v1/session")).GetProperty("userId").GetString());
        // No antiforgery header.
        Assert.Equal(HttpStatusCode.OK, (await phone.PutAsJsonAsync(Base + "pins", new[] { new { path = "/votes/100", label = "Votes" } })).StatusCode);
        // The rights stay those of the person.
        Assert.Equal(HttpStatusCode.Forbidden, (await phone.GetAsync(Base + "settings")).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await phone.DeleteAsync(SignIn)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await phone.GetAsync("/api/v1/session")).StatusCode);
    }

    [Fact]
    public async Task ACodeWorksOnceAndOnlyWithItsSecret()
    {
        await using var fixture = await CreateAsync();
        var signIns = fixture.Services.GetRequiredService<PhoneSignIns>();
        var client = await fixture.SignInAsync(null);
        async Task<HttpStatusCode> TryAsync(string code, string verifier) => (await client.PostAsJsonAsync(SignIn, new { code, verifier })).StatusCode;

        string stolen = signIns.CreateCode(Member, Challenge);
        Assert.Equal(HttpStatusCode.BadRequest, await TryAsync(stolen, "a guess"));
        Assert.Equal(HttpStatusCode.BadRequest, await TryAsync(stolen, Verifier));

        string code = signIns.CreateCode(Member, Challenge);
        Assert.Equal(HttpStatusCode.OK, await TryAsync(code, Verifier));
        Assert.Equal(HttpStatusCode.BadRequest, await TryAsync(code, Verifier));
    }

    [Fact]
    public async Task AWrongTokenNeverFallsBackToTheCookie()
    {
        await using var fixture = await CreateAsync();
        var browser = await fixture.SignInAsync(Member, token: false);
        Assert.Equal(HttpStatusCode.OK, (await browser.GetAsync("/api/v1/session")).StatusCode);
        // Otherwise a made-up token would be a way around the antiforgery check.
        browser.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "made-up");
        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.GetAsync("/api/v1/session")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.PutAsJsonAsync(Base + "pins", Array.Empty<object>())).StatusCode);
    }

    [Fact]
    public async Task CodesAndUnusedPhonesRunOut()
    {
        await using var fixture = await CreateAsync();
        var clock = new Clock();
        var signIns = new PhoneSignIns(fixture.Services.GetRequiredService<IPhoneSignInStore>(), clock);

        string late = signIns.CreateCode(Member, Challenge);
        clock.UtcNow += TimeSpan.FromMinutes(3);
        Assert.Null(await signIns.ExchangeAsync(late, Verifier, default));

        string token = (await signIns.ExchangeAsync(signIns.CreateCode(Member, Challenge), Verifier, default))!;
        clock.UtcNow += TimeSpan.FromDays(80);
        Assert.Equal(Member, await signIns.FindUserAsync(token, default));
        // Being used counts from the last time.
        clock.UtcNow += TimeSpan.FromDays(80);
        Assert.Equal(Member, await signIns.FindUserAsync(token, default));
        clock.UtcNow += TimeSpan.FromDays(91);
        Assert.Null(await signIns.FindUserAsync(token, default));
    }

    private sealed class Clock : IClock
    {
        public DateTimeOffset UtcNow { get; set; } = new(2026, 12, 23, 12, 0, 0, TimeSpan.Zero);
    }
}
