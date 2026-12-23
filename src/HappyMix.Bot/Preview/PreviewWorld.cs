using System.Globalization;
using System.Text.Json.Nodes;

namespace HappyMix.Bot.Preview;

/// <summary>
/// The pretend Discord of a local preview: one server with members, roles, channels and people in voice. The fake
/// gateway and REST client serve it in Discord's own JSON, so the rest of HappyMix sees ordinary Discord.Net objects.
/// Changes HappyMix makes (roles given or taken, roles created) are kept and sent back as gateway events.
/// </summary>
public sealed class PreviewWorld
{
    public const ulong GuildId = 900_000_000_000_000_001, BotId = 900_000_000_000_000_002, EveryoneRole = GuildId;
    public const ulong AdminRole = 900_000_000_000_001_001, ModeratorRole = 900_000_000_000_001_002, BotRole = 900_000_000_000_001_003;
    public const ulong GeneralChannel = 900_000_000_000_002_001, AnnouncementsChannel = 900_000_000_000_002_002, PenaltyChannel = 900_000_000_000_002_003;
    public const ulong LobbyVoice = 900_000_000_000_003_001, CsVoice = 900_000_000_000_003_002, DotaVoice = 900_000_000_000_003_003,
        CinemaVoice = 900_000_000_000_003_004, AfkVoice = 900_000_000_000_003_005;
    public const string GuildName = "HappyMix Preview";

    /// <summary>The people of the server: id, name, whether they are an administrator, and the voice channel they sit in.</summary>
    public static readonly (ulong Id, string Name, bool Admin, ulong? Voice)[] People =
    [
        (900_000_000_000_000_101, "Oleh Kovalenko", true, CsVoice),
        (900_000_000_000_000_102, "Anna Shevchenko", false, CsVoice),
        (900_000_000_000_000_103, "Max Bondar", false, CsVoice),
        (900_000_000_000_000_104, "Ihor Melnyk", false, DotaVoice),
        (900_000_000_000_000_105, "Sofia Tkachenko", false, CinemaVoice),
        (900_000_000_000_000_106, "Dmytro Lysenko", false, null),
        (900_000_000_000_000_107, "Kateryna Moroz", false, CinemaVoice),
        (900_000_000_000_000_108, "Taras Hnatiuk", false, null),
        (900_000_000_000_000_109, "Yuliia Pavlenko", false, null),
        (900_000_000_000_000_110, "Bohdan Savchuk", true, null),
        (900_000_000_000_000_111, "Nazar Kravets", false, LobbyVoice),
        (900_000_000_000_000_112, "Iryna Polishchuk", false, null)
    ];

    /// <summary>Roles that a shop or group can use: id, name, colour.</summary>
    public static readonly (ulong Id, string Name, uint Color)[] ExtraRoles =
    [
        (900_000_000_000_001_010, "Night owl", 0x5865F2), (900_000_000_000_001_011, "Gold", 0xF1C40F),
        (900_000_000_000_001_012, "Coach", 0x2ECC71), (900_000_000_000_001_013, "Movie buff", 0xE91E63)
    ];

    private readonly object _gate = new();
    private readonly Dictionary<ulong, List<ulong>> _memberRoles = People.ToDictionary(person => person.Id,
        person => person.Admin ? new List<ulong> { AdminRole } : []);
    private readonly List<JsonObject> _createdRoles = [];
    private readonly List<JsonObject> _createdChannels = [];
    private long _nextId = 900_000_000_000_900_000;

    /// <summary>Sends a gateway event (type, data) to the connected fake gateway, when there is one.</summary>
    public Func<string, JsonNode, Task>? Dispatch { get; set; }

    public static ulong DefaultUser => People[0].Id;

    public ulong NewId() => (ulong)Interlocked.Increment(ref _nextId);

    public static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);

    public static JsonObject User(ulong id) => id == BotId
        ? new JsonObject { ["id"] = Id(BotId), ["username"] = "HappyMix", ["global_name"] = "HappyMix", ["discriminator"] = "0", ["avatar"] = null, ["bot"] = true }
        : People.FirstOrDefault(person => person.Id == id) is { Id: > 0 } person
            ? new JsonObject
            {
                ["id"] = Id(person.Id), ["username"] = person.Name.Split(' ')[0].ToLowerInvariant() + person.Id % 1000,
                ["global_name"] = person.Name, ["discriminator"] = "0", ["avatar"] = null, ["bot"] = false
            }
            : new JsonObject { ["id"] = Id(id), ["username"] = "former" + id % 1000, ["global_name"] = null, ["discriminator"] = "0", ["avatar"] = null };

    public static bool IsMember(ulong id) => id == BotId || People.Any(person => person.Id == id);

    public JsonObject Member(ulong id)
    {
        lock (_gate)
            return new JsonObject
            {
                ["user"] = User(id), ["nick"] = null, ["joined_at"] = "2025-01-15T18:00:00+00:00", ["deaf"] = false, ["mute"] = false, ["flags"] = 0,
                ["roles"] = new JsonArray((id == BotId ? [BotRole] : _memberRoles.GetValueOrDefault(id) ?? []).Select(role => (JsonNode)Id(role)).ToArray())
            };
    }

    public JsonArray Members(ulong after, int limit) =>
        new(People.Select(person => person.Id).Append(BotId).Order().Where(id => id > after).Take(limit).Select(id => (JsonNode)Member(id)).ToArray());

    public JsonArray Roles()
    {
        static JsonObject Role(ulong id, string name, uint color, int position, string permissions, bool managed = false) => new()
        {
            ["id"] = Id(id), ["name"] = name, ["color"] = color, ["colors"] = new JsonObject { ["primary_color"] = color }, ["position"] = position,
            ["permissions"] = permissions, ["hoist"] = false, ["managed"] = managed, ["mentionable"] = true, ["flags"] = 0
        };
        var roles = new List<JsonObject>
        {
            Role(EveryoneRole, "@everyone", 0, 0, "1071698660929"),
            Role(BotRole, "HappyMix", 0x9B59B6, 20, "8", managed: true),
            Role(AdminRole, "Admin", 0xE74C3C, 10, "8"),
            Role(ModeratorRole, "Moderator", 0x3498DB, 9, "1099511627775")
        };
        roles.AddRange(ExtraRoles.Select((role, index) => Role(role.Id, role.Name, role.Color, 2 + index, "0")));
        lock (_gate)
            roles.AddRange(_createdRoles.Select(role => (JsonObject)role.DeepClone()));
        return new JsonArray(roles.Select(role => (JsonNode)role).ToArray());
    }

    public static JsonArray Channels()
    {
        static JsonObject Channel(ulong id, int type, string name, int position, ulong? parent)
        {
            var channel = new JsonObject
            {
                ["id"] = Id(id), ["type"] = type, ["name"] = name, ["position"] = position, ["guild_id"] = Id(GuildId),
                ["parent_id"] = parent is { } value ? Id(value) : null, ["permission_overwrites"] = new JsonArray(), ["nsfw"] = false
            };
            if (type == 2)
            {
                channel["bitrate"] = 64000;
                channel["user_limit"] = 0;
            }
            return channel;
        }
        const ulong text = 900_000_000_000_002_000, voice = 900_000_000_000_003_000;
        return
        [
            Channel(text, 4, "Text", 0, null), Channel(GeneralChannel, 0, "general", 1, text), Channel(AnnouncementsChannel, 0, "announcements", 2, text),
            Channel(PenaltyChannel, 0, "penalties", 3, text), Channel(voice, 4, "Voice", 4, null), Channel(LobbyVoice, 2, "Lobby", 5, voice),
            Channel(CsVoice, 2, "CS2", 6, voice), Channel(DotaVoice, 2, "Dota 2", 7, voice), Channel(CinemaVoice, 2, "Cinema", 8, voice),
            Channel(AfkVoice, 2, "AFK", 9, voice)
        ];
    }

    /// <summary>The server's channels with those HappyMix made since the start.</summary>
    public JsonArray AllChannels()
    {
        var channels = Channels();
        lock (_gate)
            foreach (var channel in _createdChannels)
                channels.Add(channel.DeepClone());
        return channels;
    }

    public async Task<JsonObject> CreateChannelAsync(JsonObject? wanted)
    {
        var channel = new JsonObject
        {
            ["id"] = Id(NewId()), ["type"] = (int?)wanted?["type"] ?? 0, ["name"] = (string?)wanted?["name"] ?? "channel", ["position"] = 20, ["guild_id"] = Id(GuildId),
            ["parent_id"] = wanted?["parent_id"]?.ToString(), ["permission_overwrites"] = new JsonArray(), ["nsfw"] = false, ["topic"] = (string?)wanted?["topic"]
        };
        lock (_gate)
            _createdChannels.Add(channel);
        if (Dispatch is { } dispatch)
            await dispatch("CHANNEL_CREATE", (JsonObject)channel.DeepClone());
        return channel;
    }

    public async Task<JsonObject?> DeleteChannelAsync(string id)
    {
        JsonObject? channel;
        lock (_gate)
        {
            channel = _createdChannels.Find(item => (string?)item["id"] == id);
            if (channel is null)
                return null;
            _createdChannels.Remove(channel);
        }
        if (Dispatch is { } dispatch)
            await dispatch("CHANNEL_DELETE", (JsonObject)channel.DeepClone());
        return channel;
    }

    public JsonObject Guild(bool withState)
    {
        var guild = new JsonObject
        {
            ["id"] = Id(GuildId), ["name"] = GuildName, ["icon"] = null, ["owner_id"] = Id(People[0].Id), ["afk_channel_id"] = Id(AfkVoice),
            ["afk_timeout"] = 300, ["verification_level"] = 0, ["default_message_notifications"] = 1, ["explicit_content_filter"] = 0,
            ["roles"] = Roles(), ["emojis"] = new JsonArray(), ["stickers"] = new JsonArray(), ["features"] = new JsonArray(), ["mfa_level"] = 0,
            ["system_channel_id"] = Id(GeneralChannel), ["system_channel_flags"] = 0, ["premium_tier"] = 0, ["preferred_locale"] = "en-US",
            ["nsfw_level"] = 0, ["premium_progress_bar_enabled"] = false, ["approximate_member_count"] = People.Length + 1
        };
        if (!withState)
            return guild;
        guild["joined_at"] = "2025-01-15T18:00:00+00:00";
        guild["large"] = false;
        guild["unavailable"] = false;
        guild["member_count"] = People.Length + 1;
        guild["members"] = Members(0, 1000);
        guild["channels"] = AllChannels();
        guild["threads"] = new JsonArray();
        guild["presences"] = new JsonArray();
        guild["stage_instances"] = new JsonArray();
        guild["guild_scheduled_events"] = new JsonArray();
        guild["voice_states"] = new JsonArray(People.Where(person => person.Voice is not null).Select(person => (JsonNode)new JsonObject
        {
            ["guild_id"] = Id(GuildId), ["channel_id"] = Id(person.Voice!.Value), ["user_id"] = Id(person.Id), ["session_id"] = "preview" + person.Id % 1000,
            ["deaf"] = false, ["mute"] = false, ["self_deaf"] = false, ["self_mute"] = person.Id % 2 == 0, ["self_video"] = false, ["suppress"] = false
        }).ToArray());
        return guild;
    }

    /// <summary>Moves someone to a voice channel, or out of voice, as if they did it in Discord.</summary>
    public async Task MoveAsync(ulong userId, ulong? channelId)
    {
        var member = Member(userId);
        if (Dispatch is { } dispatch)
            await dispatch("VOICE_STATE_UPDATE", new JsonObject
            {
                ["guild_id"] = Id(GuildId), ["channel_id"] = channelId is { } channel ? Id(channel) : null, ["user_id"] = Id(userId), ["member"] = member,
                ["session_id"] = "preview" + userId % 1000, ["deaf"] = false, ["mute"] = false, ["self_deaf"] = false, ["self_mute"] = false, ["self_video"] = false,
                ["suppress"] = false
            });
    }

    /// <summary>Gives or takes a role, then tells the gateway the member changed.</summary>
    public async Task SetRoleAsync(ulong userId, ulong roleId, bool give)
    {
        lock (_gate)
        {
            if (!_memberRoles.TryGetValue(userId, out var roles))
                return;
            roles.Remove(roleId);
            if (give)
                roles.Add(roleId);
        }
        var member = Member(userId);
        member["guild_id"] = Id(GuildId);
        if (Dispatch is { } dispatch)
            await dispatch("GUILD_MEMBER_UPDATE", member);
    }

    public async Task<JsonObject> CreateRoleAsync(string name)
    {
        var role = new JsonObject
        {
            ["id"] = Id(NewId()), ["name"] = name, ["color"] = 0, ["colors"] = new JsonObject { ["primary_color"] = 0 }, ["position"] = 1,
            ["permissions"] = "0", ["hoist"] = false, ["managed"] = false, ["mentionable"] = false, ["flags"] = 0
        };
        lock (_gate)
            _createdRoles.Add(role);
        if (Dispatch is { } dispatch)
            await dispatch("GUILD_ROLE_CREATE", new JsonObject { ["guild_id"] = Id(GuildId), ["role"] = role.DeepClone() });
        return role;
    }

    public async Task DeleteRoleAsync(ulong roleId)
    {
        lock (_gate)
            _createdRoles.RemoveAll(role => (string?)role["id"] == Id(roleId));
        if (Dispatch is { } dispatch)
            await dispatch("GUILD_ROLE_DELETE", new JsonObject { ["guild_id"] = Id(GuildId), ["role_id"] = Id(roleId) });
    }
}
