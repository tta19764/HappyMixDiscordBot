using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.WebUtilities;

namespace HappyMix.Bot.Services;

internal enum PushDelivery { Sent, UnknownPhone, Failed }

/// <summary>
/// Google's Firebase Cloud Messaging, the only way to reach an Android app that isn't open. Needs the key of a Firebase
/// project's service account in <c>Firebase:ServiceAccount</c>, as its JSON or that JSON in base64.
/// </summary>
internal sealed partial class FirebaseMessaging(IHttpClientFactory http, IConfiguration configuration, TimeProvider clock, ILogger<FirebaseMessaging> logger) : IDisposable
{
    public const string HttpClientName = "Firebase";

    // Never read from the key: whoever could change it could send the signed request elsewhere.
    private const string TokenAddress = "https://oauth2.googleapis.com/token";
    private const string Scope = "https://www.googleapis.com/auth/firebase.messaging";
    private static readonly TimeSpan[] Waits = [TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(4)];

    private readonly Account? account = Read(configuration["Firebase:ServiceAccount"], logger);
    private readonly SemaphoreSlim renewing = new(1, 1);
    private (string Token, DateTimeOffset Until) access;

    public bool IsConfigured => account is not null;

    /// <summary>Sends values the app shows by itself, so that opening the notification can lead to its page.</summary>
    public async Task<PushDelivery> SendAsync(string address, IReadOnlyDictionary<string, string> data, TimeSpan keep, CancellationToken cancellationToken)
    {
        if (account is null)
            return PushDelivery.Failed;
        var message = new
        {
            message = new
            {
                token = address,
                data,
                android = new { priority = "HIGH", ttl = ((int)keep.TotalSeconds).ToString(CultureInfo.InvariantCulture) + "s" }
            }
        };
        for (int attempt = 0; ; attempt++)
        {
            string reason;
            try
            {
                using var request = new HttpRequestMessage(HttpMethod.Post, $"https://fcm.googleapis.com/v1/projects/{Uri.EscapeDataString(account.ProjectId)}/messages:send")
                {
                    Content = JsonContent.Create(message)
                };
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await AccessAsync(account, cancellationToken));
                using var response = await http.CreateClient(HttpClientName).SendAsync(request, cancellationToken);
                if (response.IsSuccessStatusCode)
                    return PushDelivery.Sent;
                string answer = await response.Content.ReadAsStringAsync(cancellationToken);
                // The app was removed, or its address changed.
                if (response.StatusCode == HttpStatusCode.NotFound && answer.Contains("UNREGISTERED", StringComparison.Ordinal))
                    return PushDelivery.UnknownPhone;
                reason = ((int)response.StatusCode).ToString(CultureInfo.InvariantCulture);
                if (response.StatusCode == HttpStatusCode.Unauthorized)
                    access = default;
                else if (response.StatusCode != HttpStatusCode.TooManyRequests && (int)response.StatusCode < 500)
                    attempt = Waits.Length;
            }
            catch (Exception error) when (error is HttpRequestException or JsonException
                                          || (error is OperationCanceledException && !cancellationToken.IsCancellationRequested))
            {
                reason = error.Message;
            }
            if (attempt >= Waits.Length)
            {
                LogFailed(logger, reason);
                return PushDelivery.Failed;
            }
            await Task.Delay(Waits[attempt], clock, cancellationToken);
        }
    }

    /// <summary>Google's access token, which lasts an hour, for a request signed with the account's key.</summary>
    private async Task<string> AccessAsync(Account from, CancellationToken cancellationToken)
    {
        await renewing.WaitAsync(cancellationToken);
        try
        {
            var now = clock.GetUtcNow();
            if (access.Token is { } saved && access.Until > now)
                return saved;
            using var form = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "urn:ietf:params:oauth:grant-type:jwt-bearer",
                ["assertion"] = Sign(from, now)
            });
            using var response = await http.CreateClient(HttpClientName).PostAsync(new Uri(TokenAddress), form, cancellationToken);
            response.EnsureSuccessStatusCode();
            var answer = await response.Content.ReadFromJsonAsync<JsonElement>(cancellationToken);
            if (!answer.TryGetProperty("access_token", out var token) || token.GetString() is not { Length: > 0 } text)
                throw new JsonException("Google's answer has no access token.");
            int seconds = answer.TryGetProperty("expires_in", out var lasts) ? lasts.GetInt32() : 3600;
            access = (text, now.AddSeconds(seconds) - TimeSpan.FromMinutes(5));
            return text;
        }
        finally
        {
            renewing.Release();
        }
    }

    private static string Sign(Account from, DateTimeOffset now)
    {
        string text = Part(new { alg = "RS256", typ = "JWT" }) + "." + Part(new
        {
            iss = from.Email,
            scope = Scope,
            aud = TokenAddress,
            iat = now.ToUnixTimeSeconds(),
            exp = now.AddHours(1).ToUnixTimeSeconds()
        });
        return text + "." + WebEncoders.Base64UrlEncode(from.Key.SignData(Encoding.ASCII.GetBytes(text), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1));
    }

    private static string Part<T>(T value) => WebEncoders.Base64UrlEncode(JsonSerializer.SerializeToUtf8Bytes(value));

    private static Account? Read(string? setting, ILogger logger)
    {
        if (string.IsNullOrWhiteSpace(setting))
            return null;
        var key = RSA.Create();
        try
        {
            string json = setting.TrimStart().StartsWith('{') ? setting : Encoding.UTF8.GetString(Convert.FromBase64String(setting));
            using var file = JsonDocument.Parse(json);
            string Value(string name) => file.RootElement.TryGetProperty(name, out var value) && value.GetString() is { Length: > 0 } text ? text
                : throw new FormatException($"It has no {name}.");
            key.ImportFromPem(Value("private_key"));
            return new Account(Value("project_id"), Value("client_email"), key);
        }
        catch (Exception error) when (error is FormatException or JsonException or ArgumentException or CryptographicException or InvalidOperationException)
        {
            key.Dispose();
            // The error's own text could quote the key.
            LogBadKey(logger, error.GetType().Name);
            return null;
        }
    }

    public void Dispose()
    {
        account?.Key.Dispose();
        renewing.Dispose();
    }

    private sealed record Account(string ProjectId, string Email, RSA Key);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Firebase didn't take a phone notification: {Reason}")]
    private static partial void LogFailed(ILogger logger, string reason);

    [LoggerMessage(Level = LogLevel.Error, Message = "Firebase:ServiceAccount isn't a service account key ({Reason}), so phones get no notifications")]
    private static partial void LogBadKey(ILogger logger, string reason);
}
