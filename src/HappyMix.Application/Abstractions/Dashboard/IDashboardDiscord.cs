using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Coins;
using HappyMix.Domain.Abstractions;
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

public sealed record VisibleChannel(ulong Id, string Name, bool Voice);

/// <summary>What the bot posts in a group's channel.</summary>
/// <param name="ReminderMinutes">Before a confirmed event; zero for no reminders, null for the server's usual time.</param>
/// <param name="Updates">An event is planned, confirmed or cancelled.</param>
public sealed record GroupChannelPosts(bool Enabled, ulong? ChannelId, string Language, int? ReminderMinutes, bool Updates, bool Votes, bool Episodes);

public sealed record GroupChannelState(GroupChannelPosts Posts, string? ChannelName, int DefaultReminderMinutes);

/// <summary>What the bot posts about one event.</summary>
/// <param name="ReminderMinutes">Before a confirmed date; zero for no reminders, null for the server's usual time.</param>
/// <param name="Updates">A date is planned, confirmed or cancelled.</param>
public sealed record EventChannelPosts(bool Enabled, ulong? ChannelId, string Language, int? ReminderMinutes, bool Updates);

/// <param name="Own">The event has its own settings; otherwise it follows its group.</param>
/// <param name="HasGroup">There is a group to follow.</param>
public sealed record EventChannelState(bool Own, bool HasGroup, EventChannelPosts Posts, string? ChannelName, int DefaultReminderMinutes);

/// <param name="CanGive">HappyMix may give it to people: it is below HappyMix's own role and no app manages it.</param>
public sealed record ServerRole(ulong Id, string Name, string? Color, bool CanGive);

/// <param name="Channels">Text channels HappyMix can post in.</param>
/// <param name="Roles">Every role except @everyone, highest first.</param>
/// <param name="DefaultChannel">The bot's own announcement channel, when it is in this server.</param>
/// <param name="Text">How Discord writes it: &lt;:name:id&gt;, or &lt;a:name:id&gt; when it moves.</param>
public sealed record ServerEmoji(string Text, string Name);

public sealed record ServerPlaces(IReadOnlyList<TextChannel> Channels, IReadOnlyList<ServerRole> Roles, string? DefaultChannel);

/// <param name="Shows">What their Discord status says, as Discord lists it.</param>
/// <param name="Game">The game in it, if there is one.</param>
public sealed record MemberStatus(IReadOnlyList<string> Shows, string? Game);

/// <param name="Read">HappyMix may read statuses; without it there are none.</param>
public sealed record MemberStatuses(bool Read, IReadOnlyDictionary<ulong, MemberStatus> Members);

public enum PresenceState { Offline, Online, Away, Busy }

public sealed record MemberPresence(PresenceState State, bool Administrator);

/// <param name="Read">HappyMix may read who is online; without it everyone counts as offline.</param>
public sealed record MemberPresences(bool Read, IReadOnlyDictionary<ulong, MemberPresence> Members)
{
    public MemberPresence Of(ulong userId) => Members.GetValueOrDefault(userId) ?? new MemberPresence(PresenceState.Offline, false);
}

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

    /// <summary>The address of the banner on someone's Discord profile; null without one.</summary>
    Task<string?> BannerAsync(ulong userId, CancellationToken cancellationToken = default);

    /// <summary>Members who count for leaderboards: no bots and no temporary members.</summary>
    Task<IReadOnlyCollection<ulong>> RankedPeopleAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Voice channels with people in them that <paramref name="viewerId"/> can see, in Discord's order.</summary>
    Task<IReadOnlyList<VoiceRoom>> VoiceRoomsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default);

    /// <summary>Every channel that <paramref name="viewerId"/> can see.</summary>
    Task<IReadOnlyList<VisibleChannel>> ChannelsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default);

    /// <summary>Text channels whose clips the person may see; null means all of them (administrators).</summary>
    Task<IReadOnlyCollection<ulong>?> ClipChannelsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default);

    /// <summary>Gives the member a rented role or takes it away; false when HappyMix can't.</summary>
    Task<bool> ChangeRentedRoleAsync(RoleRental rental, bool give);

    /// <summary>Posts a penalty in the server's penalty channel; false when there is none or it can't be posted.</summary>
    Task<bool> PostPenaltyAsync(ulong guildId, ulong userId, CoinPenalty penalty, string reason, ulong by, CancellationToken cancellationToken = default);

    /// <summary>
    /// Appeals a member's penalty: the other administrators get a "fair or wrong" vote and a notice, and the penalty channel hears about it.
    /// </summary>
    /// <param name="site">The dashboard's address, for the link in Discord.</param>
    Task<Result> AppealPenaltyAsync(ulong guildId, ulong userId, long entryId, string site, CancellationToken cancellationToken = default);

    /// <summary>Text channels where both the person and HappyMix may post a clip.</summary>
    Task<IReadOnlyList<TextChannel>> ClipPostChannelsAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    /// <summary>Posts a clip's link in a channel for the person, and tells whoever posted it first.</summary>
    Task<ClipRepost> PostClipAsync(OutplayedClip clip, ulong channelId, ulong userId, CancellationToken cancellationToken = default);

    /// <summary>Deletes the Discord message of a clip; false when HappyMix may not.</summary>
    Task<bool> DeleteClipMessageAsync(OutplayedClip clip, CancellationToken cancellationToken = default);

    /// <summary>Whether older messages are being read for clips now.</summary>
    bool ScansClips(ulong guildId);

    /// <summary>Starts reading older messages for clips, unless that is running already.</summary>
    void StartClipScan(ulong guildId);

    /// <summary>Text channels the person can see and HappyMix can post votes in.</summary>
    Task<IReadOnlyList<TextChannel>> VoteChannelsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default);

    /// <summary>The channel a group's votes are posted in: its notification channel, when notifications are on.</summary>
    Task<TextChannel?> GroupVoteChannelAsync(ulong guildId, Guid groupId, CancellationToken cancellationToken = default);

    /// <summary>Brings a vote's Discord message up to date. A failure is left to the catch-up job.</summary>
    Task RefreshPollMessageAsync(ulong guildId, Guid pollId, CancellationToken cancellationToken = default);

    /// <summary>After a Steam import: games the person now has count as "Already have" in open buy votes, also in Discord.</summary>
    Task SyncBuyVotesAsync(ulong userId, CancellationToken cancellationToken = default);

    /// <summary>The channels and roles an administrator can choose in the settings.</summary>
    Task<ServerPlaces> PlacesAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>A text channel with this name, made when there is none yet; null when Discord refuses.</summary>
    Task<TextChannel?> CreateChannelAsync(ulong guildId, string name, CancellationToken cancellationToken = default);

    /// <summary>What members' Discord statuses say right now.</summary>
    Task<MemberStatuses> StatusesAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Who is online, and who is an administrator.</summary>
    Task<MemberPresences> PresencesAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>The server's own emojis the bot can use, by name.</summary>
    Task<IReadOnlyList<ServerEmoji>> EmojisAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Whether Discord can show the text as an emoji; empty text counts too.</summary>
    bool IsEmoji(string? text);

    /// <summary>The person's Discord roles in the server.</summary>
    Task<IReadOnlyCollection<ulong>> RolesAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    /// <summary>Who has each of the roles; without the people of a role nobody has, or when Discord refuses.</summary>
    Task<IReadOnlyDictionary<ulong, IReadOnlyList<ulong>>> RoleHoldersAsync(ulong guildId, IReadOnlyCollection<ulong> roleIds, CancellationToken cancellationToken = default);

    /// <summary>Sends a group invitation with Accept and Decline buttons. False when Discord couldn't deliver it.</summary>
    Task<bool> SendGroupInviteAsync(ulong guildId, ulong memberId, string groupName, Guid token, CancellationToken cancellationToken = default);

    /// <summary>What the bot posts for the group and where.</summary>
    Task<GroupChannelState> GroupPostsAsync(ulong guildId, Guid groupId, CancellationToken cancellationToken = default);

    /// <summary>Saves it for someone who manages the group. Returns the problem as a text key, or null.</summary>
    /// <param name="create">Post in a new channel named after the group.</param>
    Task<string?> SaveGroupPostsAsync(ulong guildId, ulong userId, Guid groupId, GroupChannelPosts posts, bool create, CancellationToken cancellationToken = default);

    /// <summary>What the bot posts about the event and where; null for someone who doesn't manage it.</summary>
    Task<EventChannelState?> EventPostsAsync(ulong guildId, ulong userId, Guid eventId, CancellationToken cancellationToken = default);

    /// <summary>Saves the event's own settings, or with null makes it follow its group. Returns the problem as a text key, or null.</summary>
    /// <param name="create">Post in a new channel named after the event.</param>
    Task<string?> SaveEventPostsAsync(ulong guildId, ulong userId, Guid eventId, EventChannelPosts? posts, bool create, CancellationToken cancellationToken = default);

    /// <summary>Posts a test message in the group's channel. Returns the problem as a text key, or null.</summary>
    Task<string?> TestGroupPostsAsync(ulong guildId, ulong userId, Guid groupId, CancellationToken cancellationToken = default);
}
