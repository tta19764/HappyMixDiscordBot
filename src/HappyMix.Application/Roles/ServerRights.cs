namespace HappyMix.Application.Roles;

public enum RightGroup { Server, Moderation, Text, Voice }

/// <param name="Key">Names the right in the API and in the texts (App_Right_*).</param>
/// <param name="Strong">Lets someone change the server or act on other people.</param>
public sealed record ServerRight(string Key, int Bit, RightGroup Group, bool Strong)
{
    internal ulong Mask => 1UL << Bit;
}

/// <summary>Discord's permissions the panel can change. Others a role has are left as they are.</summary>
public static class ServerRights
{
    public const ulong Administrator = 1UL << 3, ManageRoles = 1UL << 28;

    public static readonly IReadOnlyList<ServerRight> All =
    [
        new("administrator", 3, RightGroup.Server, true), new("manageServer", 5, RightGroup.Server, true), new("manageRoles", 28, RightGroup.Server, true),
        new("manageChannels", 4, RightGroup.Server, true), new("manageWebhooks", 29, RightGroup.Server, true), new("manageExpressions", 30, RightGroup.Server, true),
        new("createExpressions", 43, RightGroup.Server, false), new("manageEvents", 33, RightGroup.Server, true), new("createEvents", 44, RightGroup.Server, false),
        new("createInvite", 0, RightGroup.Server, false), new("viewChannels", 10, RightGroup.Server, false), new("changeNickname", 26, RightGroup.Server, false),

        new("kickMembers", 1, RightGroup.Moderation, true), new("banMembers", 2, RightGroup.Moderation, true), new("timeoutMembers", 40, RightGroup.Moderation, true),
        new("manageNicknames", 27, RightGroup.Moderation, true), new("viewAuditLog", 7, RightGroup.Moderation, false),
        new("manageMessages", 13, RightGroup.Moderation, true), new("pinMessages", 51, RightGroup.Moderation, false), new("manageThreads", 34, RightGroup.Moderation, true),
        new("muteMembers", 22, RightGroup.Moderation, true), new("deafenMembers", 23, RightGroup.Moderation, true), new("moveMembers", 24, RightGroup.Moderation, true),

        new("sendMessages", 11, RightGroup.Text, false), new("sendInThreads", 38, RightGroup.Text, false), new("createThreads", 35, RightGroup.Text, false),
        new("createPrivateThreads", 36, RightGroup.Text, false), new("readHistory", 16, RightGroup.Text, false), new("embedLinks", 14, RightGroup.Text, false),
        new("attachFiles", 15, RightGroup.Text, false), new("addReactions", 6, RightGroup.Text, false), new("externalEmojis", 18, RightGroup.Text, false),
        new("mentionEveryone", 17, RightGroup.Text, true), new("sendVoiceMessages", 46, RightGroup.Text, false), new("sendPolls", 49, RightGroup.Text, false),
        new("useCommands", 31, RightGroup.Text, false), new("bypassSlowmode", 52, RightGroup.Text, false),

        new("connect", 20, RightGroup.Voice, false), new("speak", 21, RightGroup.Voice, false), new("stream", 9, RightGroup.Voice, false),
        new("useSoundboard", 42, RightGroup.Voice, false), new("useActivities", 39, RightGroup.Voice, false), new("prioritySpeaker", 8, RightGroup.Voice, false)
    ];

    private static readonly Dictionary<string, ServerRight> ByKey = All.ToDictionary(right => right.Key, StringComparer.Ordinal);

    public static readonly ulong Known = All.Aggregate(0UL, (sum, right) => sum | right.Mask);

    public static readonly ulong Strong = All.Where(right => right.Strong).Aggregate(0UL, (sum, right) => sum | right.Mask);

    /// <summary>The names of the rights in the bits, in the catalog's order.</summary>
    public static IReadOnlyList<string> Keys(ulong rights) => All.Where(right => (rights & right.Mask) != 0).Select(right => right.Key).ToArray();

    /// <summary>The bits for the names; null when a name is unknown.</summary>
    public static ulong? Bits(IEnumerable<string> keys)
    {
        ulong sum = 0;
        foreach (string key in keys)
        {
            if (!ByKey.TryGetValue(key, out var right))
                return null;
            sum |= right.Mask;
        }
        return sum;
    }

    /// <summary>Administrator stands for every right.</summary>
    public static ulong Effective(ulong rights) => (rights & Administrator) != 0 ? ulong.MaxValue : rights;
}

/// <summary>Ready-made sets of rights, named by App_Preset_* texts.</summary>
public static class RolePresets
{
    public static readonly IReadOnlyList<(string Key, ulong Rights)> All =
    [
        (Display, 0),
        ("host", Of("createEvents", "manageEvents", "moveMembers", "prioritySpeaker", "mentionEveryone", "sendPolls")),
        ("helper", Of("manageMessages", "pinMessages", "manageThreads", "timeoutMembers", "muteMembers", "moveMembers")),
        ("moderator", Of("manageMessages", "pinMessages", "manageThreads", "timeoutMembers", "muteMembers", "deafenMembers", "moveMembers", "kickMembers", "banMembers",
            "manageNicknames", "viewAuditLog")),
        ("builder", Of("manageChannels", "manageExpressions", "createExpressions", "manageWebhooks", "manageEvents", "createEvents")),
        ("administrator", ServerRights.Administrator)
    ];

    /// <summary>The rights of a ready set by its key or of a saved one by its id; null when there is none.</summary>
    public static ulong? Rights(string set, IReadOnlyList<Abstractions.Roles.SavedPreset> saved)
    {
        foreach (var (key, rights) in All)
            if (key == set)
                return rights;
        return Guid.TryParse(set, out var id) ? saved.FirstOrDefault(preset => preset.Id == id)?.Rights : null;
    }

    /// <summary>The set without any rights.</summary>
    public const string Display = "display";

    private static ulong Of(params string[] keys) => ServerRights.Bits(keys) ?? throw new InvalidOperationException("A preset names an unknown right.");
}
