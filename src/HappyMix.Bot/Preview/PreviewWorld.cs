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

    public const ulong HelperRole = 900_000_000_000_001_020, ChatHelperRole = 900_000_000_000_001_021, LineRole = 900_000_000_000_001_022,
        AlertsRole = 900_000_000_000_001_023, OldRole = 900_000_000_000_001_024, FounderRole = 900_000_000_000_001_025;

    /// <summary>The roles of the sample game news.</summary>
    public static readonly (ulong Id, string Name)[] NewsRoles =
    [
        (900_000_000_000_001_030, "News · Dota 2"), (900_000_000_000_001_031, "News · Counter-Strike 2"), (900_000_000_000_001_032, "News · Phasmophobia")
    ];

    /// <summary>Who has which role from the start, by the last three digits of their id.</summary>
    private static readonly Dictionary<ulong, ulong[]> GivenRoles = new()
    {
        [101] = [FounderRole, LineRole, AlertsRole, NewsRoles[1].Id], [102] = [ModeratorRole, ExtraRoles[3].Id, AlertsRole, NewsRoles[2].Id], [103] = [ExtraRoles[2].Id, AlertsRole],
        [104] = [HelperRole, NewsRoles[0].Id], [105] = [ExtraRoles[3].Id], [106] = [ChatHelperRole, LineRole], [107] = [ExtraRoles[3].Id, LineRole]
    };

    private readonly object _gate = new();
    private readonly Dictionary<ulong, List<ulong>> _memberRoles = People.ToDictionary(person => person.Id,
        person => new List<ulong>([.. person.Admin ? new[] { AdminRole } : [], .. GivenRoles.GetValueOrDefault(person.Id % 1000) ?? []]));
    private readonly List<JsonObject> _roles = SampleRoles();
    private readonly List<JsonObject> _createdChannels = [];
    // The database outlives the pretend server, so ids of an earlier run must not come back as something else.
    private long _nextId = 900_000_000_000_900_000 + DateTimeOffset.UtcNow.ToUnixTimeSeconds() * 1000;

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
        lock (_gate)
            return new JsonArray(_roles.Select(role => role.DeepClone()).ToArray());
    }

    private static List<JsonObject> SampleRoles()
    {
        static JsonObject Role(ulong id, string name, uint color, int position, string permissions, bool managed = false, bool hoist = false) => new()
        {
            ["id"] = Id(id), ["name"] = name, ["color"] = color, ["colors"] = new JsonObject { ["primary_color"] = color }, ["position"] = position,
            ["permissions"] = permissions, ["hoist"] = hoist, ["managed"] = managed, ["mentionable"] = true, ["flags"] = 0
        };
        return
        [
            Role(EveryoneRole, "@everyone", 0, 0, "1071698660929"),
            // Above HappyMix's own role, so it can't be changed or moved.
            Role(FounderRole, "Founder", 0xF1C40F, 21, "0", hoist: true),
            Role(BotRole, "HappyMix", 0x9B59B6, 20, "8", managed: true),
            Role(AdminRole, "Admin", 0xE74C3C, 10, "8", hoist: true),
            Role(ModeratorRole, "Moderator", 0x3498DB, 9, "1116855083142", hoist: true),
            // For the advice on the roles page: rights that repeat a role, a line, an alert role and one nobody has.
            Role(HelperRole, "Helper", 0x1ABC9C, 8, "1099524218880"),
            Role(ChatHelperRole, "Chat helper", 0, 7, "1099524218880"),
            Role(LineRole, "─── Fun ───", 0, 6, "0"),
            .. ExtraRoles.Select((role, index) => Role(role.Id, role.Name, role.Color, 2 + index, "0", hoist: index > 1)),
            Role(AlertsRole, "CS2 pings", 0, 1, "0"),
            Role(OldRole, "Summer cup 2025", 0xE67E22, 1, "0"),
            .. NewsRoles.Select(role => Role(role.Id, role.Name, 0, 1, "0"))
        ];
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

    public async Task<JsonObject> CreateRoleAsync(JsonObject? wanted)
    {
        var role = new JsonObject
        {
            ["id"] = Id(NewId()), ["name"] = "new role", ["color"] = 0, ["colors"] = new JsonObject { ["primary_color"] = 0 }, ["position"] = 1,
            ["permissions"] = "0", ["hoist"] = false, ["managed"] = false, ["mentionable"] = false, ["flags"] = 0
        };
        Write(role, wanted);
        lock (_gate)
            _roles.Add(role);
        await TellAsync("GUILD_ROLE_CREATE", role);
        return (JsonObject)role.DeepClone();
    }

    /// <summary>Null when there is no such role.</summary>
    public async Task<JsonObject?> ChangeRoleAsync(string id, JsonObject? wanted)
    {
        JsonObject? role;
        lock (_gate)
        {
            role = _roles.Find(item => (string?)item["id"] == id);
            if (role is null)
                return null;
            Write(role, wanted);
            role = (JsonObject)role.DeepClone();
        }
        await TellAsync("GUILD_ROLE_UPDATE", role);
        return role;
    }

    /// <summary>Puts roles in other places of the list.</summary>
    public async Task MoveRolesAsync(JsonArray places)
    {
        foreach (var place in places.OfType<JsonObject>())
        {
            JsonObject? role;
            lock (_gate)
            {
                role = _roles.Find(item => (string?)item["id"] == place["id"]?.ToString());
                if (role is null || place["position"] is not { } position)
                    continue;
                role["position"] = position.DeepClone();
                role = (JsonObject)role.DeepClone();
            }
            await TellAsync("GUILD_ROLE_UPDATE", role);
        }
    }

    private static void Write(JsonObject role, JsonObject? wanted)
    {
        foreach (string key in new[] { "name", "hoist", "mentionable" })
            if (wanted?[key] is { } value)
                role[key] = value.DeepClone();
        if (wanted?["permissions"] is { } permissions)
            role["permissions"] = permissions.ToString();
        if ((wanted?["colors"]?["primary_color"] ?? wanted?["color"]) is { } color)
        {
            role["color"] = color.DeepClone();
            role["colors"] = new JsonObject { ["primary_color"] = color.DeepClone() };
        }
    }

    private Task TellAsync(string what, JsonObject role) =>
        Dispatch is { } dispatch ? dispatch(what, new JsonObject { ["guild_id"] = Id(GuildId), ["role"] = role.DeepClone() }) : Task.CompletedTask;

    public async Task DeleteRoleAsync(ulong roleId)
    {
        ulong[] had;
        lock (_gate)
        {
            _roles.RemoveAll(role => (string?)role["id"] == Id(roleId));
            had = _memberRoles.Where(pair => pair.Value.Remove(roleId)).Select(pair => pair.Key).ToArray();
        }
        if (Dispatch is not { } dispatch)
            return;
        await dispatch("GUILD_ROLE_DELETE", new JsonObject { ["guild_id"] = Id(GuildId), ["role_id"] = Id(roleId) });
        foreach (ulong user in had)
        {
            var member = Member(user);
            member["guild_id"] = Id(GuildId);
            await dispatch("GUILD_MEMBER_UPDATE", member);
        }
    }
}
