using HappyMix.Application.Guilds;

namespace HappyMix.Application.Abstractions.Dashboard;

/// <summary>A server HappyMix is in, as the dashboard lists it.</summary>
public sealed record DashboardServerInfo(ulong Id, string Name, string? IconUrl, int MemberCount);

/// <summary>
/// The signed-in person in one server. <see cref="Administrator"/> opens the admin pages; <see cref="CanModerate"/>
/// (Manage Server or Administrator) lets them manage every group.
/// </summary>
public sealed record DashboardMember(DashboardServerInfo Server, ulong UserId, bool Administrator, bool CanModerate)
{
    public GroupActor Actor => new(Server.Id, UserId, CanModerate);
}

/// <summary>Display data for a Discord user; <see cref="InServer"/> is false for someone who left.</summary>
public sealed record DashboardPerson(ulong Id, string Name, string? AvatarUrl, bool InServer, bool IsBot);

/// <summary>A voice channel with people in it.</summary>
public sealed record VoiceRoom(ulong Id, string Name, IReadOnlyList<ulong> Members);

/// <summary>A text channel by name.</summary>
public sealed record TextChannel(ulong Id, string Name);

/// <summary>What the dashboard's API needs from the live Discord connection. The bot implements it.</summary>
public interface IDashboardDiscord
{
    /// <summary>Servers where both HappyMix and the person are members, by name.</summary>
    Task<IReadOnlyList<DashboardMember>> ListServersAsync(ulong userId, CancellationToken cancellationToken = default);

    /// <summary>
    /// The person in the server, or null when they or HappyMix aren't members. Reads may use an answer a few seconds old;
    /// <paramref name="fresh"/> asks Discord again and is used before anything is changed.
    /// </summary>
    Task<DashboardMember?> FindMemberAsync(ulong guildId, ulong userId, bool fresh = false, CancellationToken cancellationToken = default);

    Task<IReadOnlyDictionary<ulong, DashboardPerson>> PeopleAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Members who count for leaderboards: no bots and no temporary members.</summary>
    Task<IReadOnlyCollection<ulong>> RankedPeopleAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Voice channels with people in them that <paramref name="viewerId"/> can see, in Discord's order.</summary>
    Task<IReadOnlyList<VoiceRoom>> VoiceRoomsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default);

    /// <summary>Text channels whose clips the person may see; null means all of them (administrators).</summary>
    Task<IReadOnlyCollection<ulong>?> ClipChannelsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default);

    /// <summary>Text channels the person can see and HappyMix can post votes in.</summary>
    Task<IReadOnlyList<TextChannel>> VoteChannelsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default);

    /// <summary>The channel a group's votes are posted in: its notification channel, when notifications are on.</summary>
    Task<TextChannel?> GroupVoteChannelAsync(ulong guildId, Guid groupId, CancellationToken cancellationToken = default);

    /// <summary>Brings a vote's Discord message up to date. A failure is left to the catch-up job.</summary>
    Task RefreshPollMessageAsync(ulong guildId, Guid pollId, CancellationToken cancellationToken = default);
}
