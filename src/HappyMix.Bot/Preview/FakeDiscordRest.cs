using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Discord.Net.Rest;

namespace HappyMix.Bot.Preview;

/// <summary>
/// Discord's HTTP API for the preview, answered from <see cref="PreviewWorld"/>. Nothing is sent over the network:
/// messages HappyMix posts land in <see cref="PreviewOutbox"/>, and role changes update the world.
/// </summary>
internal sealed partial class FakeDiscordRest(PreviewWorld world, PreviewOutbox outbox) : IRestClient
{
    private readonly System.Collections.Concurrent.ConcurrentBag<JsonObject> invites = [];

    public void SetHeader(string key, string value) { }
    public void SetCancelToken(CancellationToken cancelToken) { }
    public void Dispose() { }

    public Task<RestResponse> SendAsync(string method, string endpoint, CancellationToken cancelToken, bool headerOnly = false, string? reason = null,
        IEnumerable<KeyValuePair<string, IEnumerable<string>>>? requestHeaders = null) => AnswerAsync(method, endpoint, null);

    public Task<RestResponse> SendAsync(string method, string endpoint, string json, CancellationToken cancelToken, bool headerOnly = false, string? reason = null,
        IEnumerable<KeyValuePair<string, IEnumerable<string>>>? requestHeaders = null) => AnswerAsync(method, endpoint, json);

    public Task<RestResponse> SendAsync(string method, string endpoint, IReadOnlyDictionary<string, object> multipartParams, CancellationToken cancelToken,
        bool headerOnly = false, string? reason = null, IEnumerable<KeyValuePair<string, IEnumerable<string>>>? requestHeaders = null) =>
        AnswerAsync(method, endpoint, multipartParams.TryGetValue("payload_json", out var payload) ? payload?.ToString() : null);

    private async Task<RestResponse> AnswerAsync(string method, string endpoint, string? body)
    {
        string path = endpoint.Split('?')[0].Trim('/');
        var query = System.Web.HttpUtility.ParseQueryString(endpoint.Contains('?') ? endpoint[(endpoint.IndexOf('?') + 1)..] : "");
        string[] part = path.Split('/');
        string guild = PreviewWorld.Id(PreviewWorld.GuildId);

        switch (method, part)
        {
            case ("GET", ["users", "@me"]):
                return Ok(PreviewWorld.User(PreviewWorld.BotId));
            case ("GET", ["users", var user]) when ulong.TryParse(user, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out ulong userId):
                return Ok(PreviewWorld.User(userId));
            case ("GET", ["oauth2", "applications", "@me"]) or ("GET", ["applications", "@me"]):
                return Ok(new JsonObject
                {
                    ["id"] = PreviewWorld.Id(PreviewWorld.BotId), ["name"] = "HappyMix", ["description"] = "", ["bot_public"] = true, ["flags"] = 0,
                    ["owner"] = PreviewWorld.User(PreviewWorld.DefaultUser), ["icon"] = null, ["verify_key"] = "preview"
                });
            case ("GET", ["gateway"]) or ("GET", ["gateway", "bot"]):
                return Ok(new JsonObject
                {
                    ["url"] = "wss://preview.invalid", ["shards"] = 1,
                    ["session_start_limit"] = new JsonObject { ["total"] = 1000, ["remaining"] = 1000, ["reset_after"] = 0, ["max_concurrency"] = 1 }
                });
            case ("GET", ["users", "@me", "guilds"]):
                return Ok(new JsonArray(new JsonObject { ["id"] = guild, ["name"] = PreviewWorld.GuildName, ["icon"] = null, ["owner"] = false, ["permissions"] = "8", ["features"] = new JsonArray() }));
            case ("GET", ["guilds", var id]) when id == guild:
                return Ok(world.Guild(withState: false));
            case ("GET", ["guilds", var id, "roles"]) when id == guild:
                return Ok(world.Roles());
            case ("GET", ["guilds", var id, "channels"]) when id == guild:
                return Ok(world.AllChannels());
            case ("POST", ["guilds", var id, "channels"]) when id == guild:
                return Ok((await world.CreateChannelAsync(Read(body))).DeepClone());
            case ("DELETE", ["channels", var channel]):
                return await world.DeleteChannelAsync(channel) is { } deleted ? Ok(deleted.DeepClone()) : Error(HttpStatusCode.NotFound, 10003, "Unknown Channel");
            case ("GET", ["guilds", var id, "members"]) when id == guild:
                return Ok(world.Members(ulong.TryParse(query["after"], System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out ulong after) ? after : 0, int.TryParse(query["limit"], System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out int limit) ? limit : 1));
            case ("GET", ["guilds", var id, "members", var user]) when id == guild && ulong.TryParse(user, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out ulong userId):
                return PreviewWorld.IsMember(userId) ? Ok(world.Member(userId)) : Error(HttpStatusCode.NotFound, 10007, "Unknown Member");
            case ("PUT" or "DELETE", ["guilds", var id, "members", var user, "roles", var role]) when id == guild:
                await world.SetRoleAsync(U(user), U(role), method == "PUT");
                return NoContent();
            case ("POST", ["guilds", var id, "roles"]) when id == guild:
                return Ok(await world.CreateRoleAsync(Read(body)));
            case ("PATCH", ["guilds", var id, "roles", var role]) when id == guild:
                return await world.ChangeRoleAsync(role, Read(body)) is { } changed ? Ok(changed) : Error(HttpStatusCode.NotFound, 10011, "Unknown Role");
            case ("PATCH", ["guilds", var id, "roles"]) when id == guild:
                await world.MoveRolesAsync(JsonNode.Parse(body ?? "[]") as JsonArray ?? []);
                return Ok(world.Roles());
            case ("PUT", ["channels", _, "permissions", _]):
                return NoContent();
            case ("DELETE", ["guilds", var id, "roles", var role]) when id == guild:
                await world.DeleteRoleAsync(U(role));
                return NoContent();
            case ("GET", ["channels", var channel]):
                return world.AllChannels().FirstOrDefault(item => (string?)item?["id"] == channel) is { } found
                    ? Ok(found.DeepClone()) : Error(HttpStatusCode.NotFound, 10003, "Unknown Channel");
            case ("POST", ["users", "@me", "channels"]):
                ulong recipient = ulong.TryParse(Read(body)?["recipient_id"]?.ToString(), System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out ulong to) ? to : 0;
                return Ok(new JsonObject
                {
                    ["id"] = PreviewWorld.Id(PreviewOutbox.DmChannel(recipient)), ["type"] = 1,
                    ["recipients"] = new JsonArray(PreviewWorld.User(recipient))
                });
            case ("POST", ["channels", var channel, "messages"]):
                return Ok(outbox.Post(world, U(channel), Read(body)));
            case ("PATCH", ["channels", var channel, "messages", var message]):
                return Ok(outbox.Edit(world, U(channel), U(message), Read(body)));
            case ("GET", ["channels", _, "messages", ..]):
                return Ok(new JsonArray());
            case ("POST", ["channels", var channel, "invites"]):
            {
                // Guest invites: a made-up code that no join ever uses, so the page can show and list the link.
                var options = Read(body);
                var invite = new JsonObject
                {
                    ["code"] = "preview" + Random.Shared.Next(1000, 9999).ToString(System.Globalization.CultureInfo.InvariantCulture),
                    ["guild"] = new JsonObject { ["id"] = guild, ["name"] = "HappyMix Preview" },
                    ["channel"] = new JsonObject { ["id"] = channel, ["name"] = "channel", ["type"] = 2 },
                    ["uses"] = 0, ["max_uses"] = (int?)options?["max_uses"] ?? 0, ["max_age"] = (int?)options?["max_age"] ?? 0,
                    ["temporary"] = false, ["created_at"] = DateTimeOffset.UtcNow.ToString("O", System.Globalization.CultureInfo.InvariantCulture)
                };
                invites.Add(invite);
                return Ok(invite.DeepClone());
            }
            case ("GET", ["guilds", var id, "invites"]) when id == guild:
                return Ok(new JsonArray([.. invites.Select(invite => invite.DeepClone())]));
            case ("GET", ["applications", _, "emojis"]):
                return Ok(new JsonObject { ["items"] = new JsonArray() });
            case ("POST", ["applications", _, "emojis"]):
                return Ok(new JsonObject
                {
                    ["id"] = PreviewWorld.Id((ulong)Interlocked.Increment(ref nextEmoji)), ["name"] = (string?)Read(body)?["name"], ["roles"] = new JsonArray(),
                    ["user"] = PreviewWorld.User(PreviewWorld.BotId), ["require_colons"] = true, ["managed"] = false, ["animated"] = false, ["available"] = true
                });
            case (_, ["applications", ..]):
                return method == "GET" || method == "PUT" ? Ok(new JsonArray()) : Ok(Read(body) ?? new JsonObject());
            case (_, ["interactions", ..]) or (_, ["webhooks", ..]):
                return NoContent();
            case ("GET", _):
                return Error(HttpStatusCode.NotFound, 0, "Not in the preview");
            default:
                return NoContent();
        }
    }

    private static long nextEmoji = 900_000_000_000_700_000;

    private static ulong U(string text) => ulong.Parse(text, System.Globalization.CultureInfo.InvariantCulture);

    private static JsonObject? Read(string? body) => body is { Length: > 0 } ? JsonNode.Parse(body) as JsonObject : null;

    private static RestResponse Ok(JsonNode body) => Response(HttpStatusCode.OK, body.ToJsonString());

    private static RestResponse NoContent() => Response(HttpStatusCode.NoContent, "");

    private static RestResponse Error(HttpStatusCode status, int code, string message) =>
        Response(status, new JsonObject { ["code"] = code, ["message"] = message }.ToJsonString());

    private static RestResponse Response(HttpStatusCode status, string body) =>
        new(status, new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) { ["Content-Type"] = "application/json" },
            new MemoryStream(Encoding.UTF8.GetBytes(body)));
}
