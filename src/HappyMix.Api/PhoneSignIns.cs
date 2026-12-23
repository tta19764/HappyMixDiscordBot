using System.Collections.Concurrent;
using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Profiles;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace HappyMix.Api;

/// <summary>
/// Signing in on the phone. The app opens the site's sign-in in the phone's browser with the hash of a secret it made up;
/// the browser brings back a code that works once, for two minutes and only together with that secret, and the app swaps
/// it for a token that it sends with every request.
/// </summary>
public sealed class PhoneSignIns(IPhoneSignInStore store, IClock clock)
{
    public const string Scheme = "Phone";

    /// <summary>A phone that isn't used this long has to sign in again.</summary>
    public static readonly TimeSpan Lifetime = TimeSpan.FromDays(90);

    private static readonly TimeSpan CodeLifetime = TimeSpan.FromMinutes(2);

    private readonly ConcurrentDictionary<string, Pending> codes = new();

    /// <summary>A SHA-256 hash in base64url, which is always 43 characters.</summary>
    public static bool IsChallenge(string? text) => text is { Length: 43 } && text.All(character => char.IsAsciiLetterOrDigit(character) || character is '-' or '_');

    public string CreateCode(ulong userId, string challenge)
    {
        var now = clock.UtcNow;
        foreach (var (old, pending) in codes)
            if (pending.EndsAt <= now)
                codes.TryRemove(old, out _);
        string code = Secret();
        codes[code] = new Pending(userId, challenge, now + CodeLifetime);
        return code;
    }

    /// <summary>The new token, or null when the code is wrong, used, too old or someone else's.</summary>
    public async Task<string?> ExchangeAsync(string code, string verifier, CancellationToken cancellationToken)
    {
        // Taken before it is checked: a code gets one try.
        if (!codes.TryRemove(code, out var pending) || pending.EndsAt <= clock.UtcNow
            || !CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(pending.Challenge), Encoding.ASCII.GetBytes(Hash(verifier))))
            return null;
        string token = Secret();
        var now = clock.UtcNow;
        await store.AddAsync(new PhoneSignIn(Hash(token), pending.UserId, now, now), now - Lifetime, cancellationToken);
        return token;
    }

    public async Task<ulong?> FindUserAsync(string token, CancellationToken cancellationToken)
    {
        string hash = Hash(token);
        var now = clock.UtcNow;
        if (await store.GetAsync(hash, cancellationToken) is not { } signIn || signIn.UsedAt < now - Lifetime)
            return null;
        // Once a day is enough to know that the phone is still used.
        if (signIn.UsedAt < now - TimeSpan.FromDays(1))
            await store.SetUsedAsync(hash, now, cancellationToken);
        return signIn.UserId;
    }

    public Task RemoveAsync(string token, CancellationToken cancellationToken) => store.RemoveAsync(Hash(token), cancellationToken);

    /// <summary>The token in the Authorization header.</summary>
    internal static string? TokenOf(HttpRequest request) =>
        request.Headers.Authorization.ToString() is { } header && header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase) ? header["Bearer ".Length..].Trim() : null;

    /// <summary>What the sign-in of this request is saved under; null when it isn't from the phone app.</summary>
    internal static string? KeyOf(HttpRequest request) => TokenOf(request) is { } token ? Hash(token) : null;

    /// <summary>
    /// Whether this request signed in with the phone's token. Browsers never add it by themselves, so such a request needs no
    /// antiforgery token.
    /// </summary>
    internal static bool IsPhone(ClaimsPrincipal user) => user.Identity is { IsAuthenticated: true, AuthenticationType: Scheme };

    private static string Secret() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));

    private static string Hash(string text) => WebEncoders.Base64UrlEncode(SHA256.HashData(Encoding.UTF8.GetBytes(text)));

    private sealed record Pending(ulong UserId, string Challenge, DateTimeOffset EndsAt);
}

internal sealed class PhoneTokenHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder, PhoneSignIns signIns)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (PhoneSignIns.TokenOf(Request) is not { } token)
            return AuthenticateResult.NoResult();
        if (await signIns.FindUserAsync(token, Context.RequestAborted) is not { } userId)
            return AuthenticateResult.Fail("Unknown token.");
        var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, userId.ToString(CultureInfo.InvariantCulture))], PhoneSignIns.Scheme);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name));
    }
}

public static class PhoneSignInSetup
{
    /// <summary>Adds the phone's tokens next to the cookie. A request with a token is judged by the token alone, never by a cookie it also has.</summary>
    public static AuthenticationBuilder AddPhoneSignIns(this AuthenticationBuilder authentication)
    {
        authentication.Services.AddSingleton<PhoneSignIns>();
        authentication.Services.Configure<CookieAuthenticationOptions>(CookieAuthenticationDefaults.AuthenticationScheme,
            options => options.ForwardDefaultSelector = context => PhoneSignIns.TokenOf(context.Request) is null ? null : PhoneSignIns.Scheme);
        return authentication.AddScheme<AuthenticationSchemeOptions, PhoneTokenHandler>(PhoneSignIns.Scheme, null);
    }
}
