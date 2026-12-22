using HappyMix.Application.Abstractions.Activity;

namespace HappyMix.Application.Abstractions.Dashboard;

/// <param name="Protected">The owner and administrators: they are never offered for removal.</param>
public sealed record AdminMember(ulong Id, DateTimeOffset? JoinedAt, bool IsBot, bool Protected);

/// <param name="Kind">voice, text or forum.</param>
/// <param name="Protected">The server relies on it (rules, system, AFK, updates, widget or safety channel).</param>
public sealed record AdminChannel(ulong Id, string Name, string Kind, string? Category, DateTimeOffset CreatedAt, int InVoice, bool Protected);

/// <param name="Members">Everyone except temporary members, who don't count anywhere.</param>
/// <param name="Complete">False when Discord didn't give the whole member list.</param>
public sealed record ServerCensus(IReadOnlyList<AdminMember> Members, IReadOnlyList<AdminChannel> Channels, bool Complete);

/// <param name="Skipped">Not removed: active again, protected, gone, or refused by Discord.</param>
public sealed record CleanupResult(int Removed, int Skipped);

public sealed record DiscordRole(string Name, string? Color);

/// <summary>What Discord shows for a member right now.</summary>
/// <param name="VoiceState">Words like "self-muted" and "streaming".</param>
/// <param name="Pending">Hasn't accepted the server's rules yet.</param>
public sealed record MemberOnDiscord(string? UserName, DateTimeOffset? JoinedAt, DateTimeOffset CreatedAt, IReadOnlyList<DiscordRole> Roles, string? VoiceChannel,
    IReadOnlyList<string> VoiceState, string Status, IReadOnlyList<string> Shows, bool Pending, DateTimeOffset? BoostingSince, DateTimeOffset? TimedOutUntil, bool Administrator);

public sealed record InviteChannel(ulong Id, string Name, bool Voice);

/// <summary>What HappyMix can do about newcomers on the server.</summary>
/// <param name="QueueOn">The queue is on in the bot's configuration.</param>
/// <param name="CanKick">HappyMix may remove members.</param>
/// <param name="CanInvite">HappyMix may see which invite someone used, which guest links need.</param>
public sealed record NewcomerDesk(bool QueueOn, bool CanKick, bool CanInvite, IReadOnlyList<InviteChannel> Channels, IReadOnlySet<ulong> InVoice);

public enum NewcomerDecision { Regular, Temporary, Remove }

/// <summary>WaitingForVoice: removed once they leave voice. Stale: someone decided before, or they left.</summary>
public enum NewcomerOutcome { Kept, Removed, WaitingForVoice, Failed, Stale }

/// <summary>What administrators do on a server beyond settings: cleaning up, newcomers, and looking at one member. The bot implements it.</summary>
public interface IServerAdministration
{
    /// <summary>How many members or channels one clean-up may take.</summary>
    public const int CleanupLimit = 100;

    Task<ServerCensus> CensusAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>When the newest message in each channel was posted. Channels HappyMix can't read are left out.</summary>
    Task<IReadOnlyDictionary<ulong, DateTimeOffset>> LastMessagesAsync(ulong guildId, IReadOnlyCollection<ulong> channels, CancellationToken cancellationToken = default);

    /// <summary>Removes members who are still inactive for that many days; everything is checked again first.</summary>
    Task<CleanupResult> KickInactiveAsync(ulong guildId, ulong adminId, IReadOnlyCollection<ulong> members, int idleDays, CancellationToken cancellationToken = default);

    /// <summary>Deletes channels that are still quiet for that many days; everything is checked again first.</summary>
    Task<CleanupResult> DeleteQuietChannelsAsync(ulong guildId, ulong adminId, IReadOnlyCollection<ulong> channels, int idleDays, CancellationToken cancellationToken = default);

    Task<MemberOnDiscord> MemberAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    Task<NewcomerDesk> NewcomerDeskAsync(ulong guildId, CancellationToken cancellationToken = default);

    Task<NewcomerOutcome> DecideAsync(ulong guildId, ulong userId, ulong adminId, NewcomerDecision decision, CancellationToken cancellationToken = default);

    /// <summary>A link whose guests are temporary at once. Returns the problem as a text key when it couldn't be made.</summary>
    /// <param name="uses">0 for no limit.</param>
    Task<(TemporaryInvite? Invite, string? Problem)> InviteGuestsAsync(ulong guildId, ulong adminId, ulong channelId, int uses, int hours, CancellationToken cancellationToken = default);
}
