using System.Collections.Concurrent;
using System.Text.Json.Nodes;

namespace HappyMix.Bot.Preview;

/// <summary>What HappyMix posted or sent while in preview: channel messages and DMs, newest first, for the /preview page.</summary>
public sealed partial class PreviewOutbox
{
    public sealed record Message(ulong Id, ulong ChannelId, string Where, string? Content, IReadOnlyList<(string? Title, string? Description)> Embeds,
        DateTimeOffset At, bool Edited);

    private const ulong DmBase = 900_000_000_000_500_000;
    private readonly ConcurrentQueue<Message> _messages = new();
    private long _nextId = 900_000_000_000_600_000;

    public IReadOnlyList<Message> All => _messages.Reverse().ToArray();

    /// <summary>Discord markup as a reader sees it: mentions as names, timestamps as local times.</summary>
    public static string Readable(string text) => Markup().Replace(text, match => match.Groups["user"].Success
        ? "@" + ((string?)PreviewWorld.People.FirstOrDefault(person => PreviewWorld.Id(person.Id) == match.Groups["user"].Value).Name ?? "someone")
        : DateTimeOffset.FromUnixTimeSeconds(long.Parse(match.Groups["time"].Value, System.Globalization.CultureInfo.InvariantCulture))
            .ToLocalTime().ToString("ddd d MMM, HH:mm", System.Globalization.CultureInfo.InvariantCulture));

    [System.Text.RegularExpressions.GeneratedRegex(@"<@!?(?<user>\d+)>|<t:(?<time>\d+)(:[a-zA-Z])?>")]
    private static partial System.Text.RegularExpressions.Regex Markup();

    public static ulong DmChannel(ulong userId) => DmBase + userId % 1000;

    public JsonObject Post(PreviewWorld world, ulong channelId, JsonObject? body)
    {
        ulong id = (ulong)Interlocked.Increment(ref _nextId);
        Keep(id, channelId, body, edited: false);
        return Reply(id, channelId, body);
    }

    public JsonObject Edit(PreviewWorld world, ulong channelId, ulong messageId, JsonObject? body)
    {
        Keep(messageId, channelId, body, edited: true);
        return Reply(messageId, channelId, body);
    }

    private void Keep(ulong id, ulong channelId, JsonObject? body, bool edited)
    {
        string where = channelId >= DmBase && channelId < DmBase + 1000
            ? "DM to " + ((string?)PreviewWorld.People.FirstOrDefault(person => person.Id % 1000 == channelId - DmBase).Name ?? "someone")
            : "#" + ((string?)PreviewWorld.Channels().FirstOrDefault(item => (string?)item?["id"] == PreviewWorld.Id(channelId))?["name"] ?? channelId.ToString(System.Globalization.CultureInfo.InvariantCulture));
        var embeds = (body?["embeds"] as JsonArray ?? []).OfType<JsonObject>()
            .Select(embed => ((string?)embed["title"], (string?)embed["description"])).ToArray();
        _messages.Enqueue(new Message(id, channelId, where, Text(body), embeds, DateTimeOffset.UtcNow, edited));
        while (_messages.Count > 200)
            _messages.TryDequeue(out _);
    }

    /// <summary>The text of a message; one made of components has it in those.</summary>
    private static string? Text(JsonObject? body)
    {
        var texts = new List<string>();
        void Read(JsonNode? components)
        {
            foreach (var part in (components as JsonArray ?? []).OfType<JsonObject>())
            {
                if ((int?)part["type"] == 10 && (string?)part["content"] is { } text)
                    texts.Add(text);
                Read(part["components"]);
            }
        }
        Read(body?["components"]);
        return (string?)body?["content"] is { Length: > 0 } content || texts.Count == 0 ? (string?)body?["content"] : string.Join('\n', texts);
    }

    private static JsonObject Reply(ulong id, ulong channelId, JsonObject? body)
    {
        var reply = MessageJson(id, channelId, body);
        // Discord leaves guild_id out of DM messages; a null there breaks Discord.Net.
        if (channelId < DmBase || channelId >= DmBase + 1000)
            reply["guild_id"] = PreviewWorld.Id(PreviewWorld.GuildId);
        return reply;
    }

    private static JsonObject MessageJson(ulong id, ulong channelId, JsonObject? body) => new()
    {
        ["id"] = PreviewWorld.Id(id), ["channel_id"] = PreviewWorld.Id(channelId),
        ["author"] = PreviewWorld.User(PreviewWorld.BotId), ["content"] = (string?)body?["content"] ?? "", ["timestamp"] = DateTimeOffset.UtcNow.ToString("o"),
        ["edited_timestamp"] = null, ["tts"] = false, ["mention_everyone"] = false, ["mentions"] = new JsonArray(), ["mention_roles"] = new JsonArray(),
        ["attachments"] = new JsonArray(), ["embeds"] = body?["embeds"]?.DeepClone() ?? new JsonArray(), ["components"] = body?["components"]?.DeepClone() ?? new JsonArray(),
        ["pinned"] = false, ["type"] = 0, ["flags"] = 0
    };
}
