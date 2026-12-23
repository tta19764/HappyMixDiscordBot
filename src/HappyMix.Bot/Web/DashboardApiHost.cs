using HappyMix.Bot.Configuration;
using System.Collections.Concurrent;
using System.Globalization;
using Discord;
using Discord.Interactions;
using Discord.WebSocket;
using HappyMix.Api;
using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Polls;
using HappyMix.Application.Coins;
using HappyMix.Domain.Abstractions;
using HappyMix.Bot.Interactions;
using HappyMix.Bot.Services;
using HappyMix.Infrastructure.PandaScore;
using MediatR;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Web;

/// <summary>Gives the API the dashboard's texts and the bot's default time zone.</summary>
internal sealed class DashboardApiHost(IStringLocalizer<DashboardResources> text, IOptions<PandaScoreOptions> options, InteractionService interactions, SteamArt art) : IApiHost
{
    public string DefaultTimeZone => options.Value.TimeZoneId;

    public string Translate(string messageOrKey, params object[] arguments) => text.Message(messageOrKey, arguments).Value;

    public IReadOnlyList<CommandGroup> Commands() => CommandHelp.Read(interactions)
        .GroupBy(command => command.Path.Contains(' ', StringComparison.Ordinal) ? command.Path.Split(' ')[0] : "general")
        .Select(group => new CommandGroup(group.Key, Translate(CommandHelp.Flow(group.Key)), group.Select(command => new SlashCommand(command.Path, Translate(command.Description),
            command.Flow.Length > 0 ? Translate(command.Flow) : "", command.Options.Select(option => new CommandOption(option.Name, Translate(option.Description), option.IsRequired)).ToArray()))
            .ToArray())).ToArray();

    public async Task<string?> GamePictureAsync(string appId, CancellationToken cancellationToken) =>
        SteamArt.IsAppId(appId) ? await art.HeaderAsync(appId, cancellationToken) : null;

    /// <summary>What this deployment gives servers that haven't chosen their own teams and streams.</summary>
    public static EsportsSetup EsportsSetup(IServiceProvider services)
    {
        var teams = services.GetRequiredService<IOptions<PandaScoreOptions>>().Value;
        var channels = services.GetRequiredService<IOptions<DiscordOptions>>().Value;
        return new(new(teams.DefaultCounterStrikeTeams, channels.CounterStrikeTwitchChannels, teams.CounterStrikeTeamAliases),
            new(teams.DefaultDota2Teams, channels.Dota2TwitchChannels, teams.Dota2TeamAliases), channels.MaxFollowedTeamsPerGame, channels.MaxTwitchChannelsPerGame,
            services.GetRequiredService<IOptions<CommunityDefaults>>().Value);
    }
}

/// <summary>Answers the API's questions about Discord from the live connection.</summary>
internal sealed class DashboardDiscord(DiscordSocketClient discord, IMemberDirectory directory, NewcomerWatcher newcomers, OutplayedClipWatcher clips,
    PollMessages polls, EventNotificationSettings notifications, ISender sender, TimeProvider clock,
    IOptions<DiscordOptions> discordOptions, NotificationChannels channels, IConfiguration configuration,
    DashboardNotices notices, CoinRoles coinRoles, ICoinStore coins, IPollStore pollStore) : IDashboardDiscord
{
    /// <summary>One page asks for many blocks at once: they share one answer from Discord.</summary>
    private static readonly TimeSpan MemberLifetime = TimeSpan.FromSeconds(15);
    private readonly ConcurrentDictionary<(ulong Guild, ulong User), (DateTimeOffset Until, Lazy<Task<IGuildUser?>> Member)> members = new();

    private static readonly TimeSpan BannerLifetime = TimeSpan.FromMinutes(30);
    private readonly ConcurrentDictionary<ulong, (DateTimeOffset Until, string? Url)> banners = new();

    public async Task<IReadOnlyList<DashboardMember>> ListServersAsync(ulong userId, CancellationToken cancellationToken = default)
    {
        var found = await Task.WhenAll(discord.Guilds.Select(guild => FindMemberAsync(guild.Id, userId, false, cancellationToken)));
        return found.OfType<DashboardMember>().OrderBy(member => member.Server.Name, StringComparer.CurrentCultureIgnoreCase).ToArray();
    }

    public async Task<DashboardMember?> FindMemberAsync(ulong guildId, ulong userId, bool fresh = false, CancellationToken cancellationToken = default)
    {
        if (await MemberAsync(guildId, userId, fresh, cancellationToken) is not { } member || discord.GetGuild(guildId) is not { } guild)
            return null;
        var permissions = member.GuildPermissions;
        return new DashboardMember(new DashboardServerInfo(guild.Id, guild.Name, guild.IconUrl, guild.MemberCount), userId, permissions.Administrator,
            permissions.ManageGuild || permissions.Administrator);
    }

    public async Task<IReadOnlyDictionary<ulong, DashboardPerson>> PeopleAsync(ulong guildId, CancellationToken cancellationToken = default) =>
        (await directory.GetMembersAsync(guildId, cancellationToken)).Members.ToDictionary(entry => entry.Key, entry => new DashboardPerson(entry.Key,
            entry.Value.DisplayName, entry.Value.AvatarUrl, entry.Value.InServer, entry.Value.IsBot));

    public async Task<string?> BannerAsync(ulong userId, CancellationToken cancellationToken = default)
    {
        var now = clock.GetUtcNow();
        if (banners.TryGetValue(userId, out var known) && known.Until > now)
            return known.Url;
        string? url = null;
        try
        {
            url = (await discord.Rest.GetUserAsync(userId, new RequestOptions { CancelToken = cancellationToken }))?.GetBannerUrl(size: 1024);
        }
        catch (Exception error) when (error is Discord.Net.HttpException or HttpRequestException or TimeoutException)
        {
            // The card shows its color, and a later look asks again.
        }
        banners[userId] = (now + BannerLifetime, url);
        return url;
    }

    public async Task<IReadOnlyCollection<ulong>> RankedPeopleAsync(ulong guildId, CancellationToken cancellationToken = default) =>
        (await directory.GetMembersAsync(guildId, cancellationToken)).Members.Values
            .Where(member => member is { InServer: true, IsBot: false } && !newcomers.IsTemporary(guildId, member.Id)).Select(member => member.Id).ToArray();

    public async Task<IReadOnlyList<VoiceRoom>> VoiceRoomsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default)
    {
        if (discord.GetGuild(guildId) is not { } guild || await MemberAsync(guildId, viewerId, false, cancellationToken) is not { } viewer)
            return [];
        return guild.VoiceChannels.Where(channel => viewer.GetPermissions(channel).ViewChannel).OrderBy(channel => channel.Category?.Position ?? -1)
            .ThenBy(channel => channel.Position).Select(channel => new VoiceRoom(channel.Id, channel.Name,
                channel.ConnectedUsers.Where(user => !user.IsBot).Select(user => user.Id).ToArray())).Where(room => room.Members.Count > 0).ToArray();
    }

    public async Task<IReadOnlyList<VisibleChannel>> ChannelsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default)
    {
        if (discord.GetGuild(guildId) is not { } guild || await MemberAsync(guildId, viewerId, false, cancellationToken) is not { } viewer)
            return [];
        // Kinds of channels Discord.Net doesn't know are in this list too, and asking for permissions in one throws.
        return guild.Channels.Where(channel => channel is INestedChannel && viewer.GetPermissions(channel).ViewChannel)
            .Select(channel => new VisibleChannel(channel.Id, channel.Name, channel is SocketVoiceChannel)).ToArray();
    }

    public async Task<IReadOnlyCollection<ulong>?> ClipChannelsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default) =>
        await MemberAsync(guildId, viewerId, false, cancellationToken) is not { } viewer ? []
            : viewer.GuildPermissions.Administrator ? null : clips.VisibleChannels(guildId, viewer);

    public Task<bool> ChangeRentedRoleAsync(RoleRental rental, bool give) => give ? coinRoles.GiveAsync(rental) : coinRoles.TakeAsync(rental);

    public async Task<bool> PostPenaltyAsync(ulong guildId, ulong userId, CoinPenalty penalty, string reason, ulong by, CancellationToken cancellationToken = default) =>
        await coinRoles.PostPenaltyAsync(await coins.GetSettingsAsync(guildId, cancellationToken), userId, penalty.Taken, reason, by, penalty.Balance);

    public async Task<Result> AppealPenaltyAsync(ulong guildId, ulong userId, long entryId, string site, CancellationToken cancellationToken = default)
    {
        ulong[] admins = discord.GetGuild(guildId)?.Users.Where(user => !user.IsBot && user.GuildPermissions.Administrator).Select(user => user.Id).ToArray() ?? [];
        var entry = await coins.EntryAsync(guildId, entryId, cancellationToken);
        var people = await PeopleAsync(guildId, cancellationToken);
        string Name(ulong id) => people.GetValueOrDefault(id)?.Name ?? id.ToString(CultureInfo.InvariantCulture);
        string language = coinRoles.Language;
        string question = entry is null ? "" : NotificationText.Get(language, "Coins_AppealQuestion", Name(userId), -entry.Amount, entry.By is { } by ? Name(by) : "—",
            entry.Note ?? "");
        var settings = await coins.GetSettingsAsync(guildId, cancellationToken);
        // The vote goes to the penalty channel too, as a card only the deciding administrators can use.
        var result = await sender.Send(new AppealPenaltyCommand(guildId, userId, entryId, admins, question.Length > 300 ? question[..300] : question,
            NotificationText.Get(language, "Coins_AppealFair"), NotificationText.Get(language, "Coins_AppealWrong"),
            settings.PenaltyChannelId == 0 ? null : settings.PenaltyChannelId), cancellationToken);
        if (result.IsFailure)
            return Result.Failure(result.Error);
        var appeal = result.Value;
        string votes = $"/votes/{guildId}#active";
        await coinRoles.PostAppealAsync(settings, appeal, site + votes);
        await polls.SyncAsync(appeal.PollId, guildId, cancellationToken);
        await notices.AddAsync(guildId, (await pollStore.GetAsync(guildId, appeal.PollId))?.Audience ?? [], "AppealVote",
            [Name(userId), appeal.Amount.ToString(CultureInfo.InvariantCulture)], votes, cancellationToken);
        return Result.Success();
    }

    public async Task<IReadOnlyList<TextChannel>> ClipPostChannelsAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default) =>
        await MemberAsync(guildId, userId, false, cancellationToken) is { } member
            ? clips.PostableChannels(guildId, member).Select(channel => new TextChannel(channel.Id, channel.Name)).ToArray() : [];

    public async Task<ClipRepost> PostClipAsync(OutplayedClip clip, ulong channelId, ulong userId, CancellationToken cancellationToken = default)
    {
        if (await MemberAsync(clip.GuildId, userId, false, cancellationToken) is not { } member)
            return ClipRepost.NotAllowed;
        var result = await clips.RepostAsync(clip, channelId, member);
        if (result == ClipRepost.Posted && clip.AuthorId != userId)
            await notices.AddAsync(clip.GuildId, clip.AuthorId, "ClipReposted", [clip.GameName, "#" + clips.ChannelName(clip.GuildId, channelId), member.DisplayName],
                $"/clips/{clip.GuildId}#clip-{Uri.EscapeDataString(clip.ClipId)}", null, cancellationToken);
        return result;
    }

    public Task<bool> DeleteClipMessageAsync(OutplayedClip clip, CancellationToken cancellationToken = default) =>
        clips.DeleteMessageAsync(clip.GuildId, clip.ChannelId, clip.MessageId);

    public bool ScansClips(ulong guildId) => clips.Scanning(guildId);

    public void StartClipScan(ulong guildId) => clips.StartScan(guildId);

    public async Task<IReadOnlyList<TextChannel>> VoteChannelsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default)
    {
        if (discord.GetGuild(guildId) is not { } guild || await MemberAsync(guildId, viewerId, false, cancellationToken) is not { } viewer)
            return [];
        return guild.TextChannels.Where(channel => channel.GetChannelType() == ChannelType.Text && viewer.GetPermissions(channel).ViewChannel
                && guild.CurrentUser.GetPermissions(channel) is { ViewChannel: true, SendMessages: true, EmbedLinks: true })
            .OrderBy(channel => channel.Position).Select(channel => new TextChannel(channel.Id, channel.Name)).ToArray();
    }

    public Task<ServerPlaces> PlacesAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        if (discord.GetGuild(guildId) is not { } guild)
            return Task.FromResult(new ServerPlaces([], [], null));
        return Task.FromResult(new ServerPlaces(
            guild.TextChannels.Where(channel => channel.GetChannelType() == ChannelType.Text
                    && guild.CurrentUser.GetPermissions(channel) is { ViewChannel: true, SendMessages: true, EmbedLinks: true })
                .OrderBy(channel => channel.Position).Select(channel => new TextChannel(channel.Id, channel.Name)).ToArray(),
            guild.Roles.Where(role => role.Id != guild.Id).OrderByDescending(role => role.Position)
                .Select(role => new ServerRole(role.Id, role.Name, role.Colors.PrimaryColor.RawValue == 0 ? null
                    : "#" + role.Colors.PrimaryColor.RawValue.ToString("x6", System.Globalization.CultureInfo.InvariantCulture), CoinRoles.CanGive(guild, role))).ToArray(),
            guild.GetTextChannel(discordOptions.Value.AnnouncementChannelId)?.Name));
    }

    public Task<MemberStatuses> StatusesAsync(ulong guildId, CancellationToken cancellationToken = default) => Task.FromResult(new MemberStatuses(
        LivePresenceWatcher.Enabled(configuration), (discord.GetGuild(guildId)?.Users ?? []).Where(user => user.Activities?.Count > 0).ToDictionary(user => user.Id,
            user => new MemberStatus(user.Activities.Where(activity => activity.Type != ActivityType.CustomStatus).Select(activity => $"{activity.Type}: {activity.Name}").ToArray(),
                LivePresenceWatcher.Playing(user)?.Name))));

    public Task<MemberPresences> PresencesAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        var guild = discord.GetGuild(guildId);
        bool read = LivePresenceWatcher.Enabled(configuration);
        return Task.FromResult(new MemberPresences(read, (guild?.Users ?? []).ToDictionary(user => user.Id, user => new MemberPresence(!read ? PresenceState.Offline : user.Status switch
        {
            UserStatus.Online => PresenceState.Online,
            UserStatus.Idle or UserStatus.AFK => PresenceState.Away,
            UserStatus.DoNotDisturb => PresenceState.Busy,
            _ => PresenceState.Offline
        }, user.GuildPermissions.Administrator || guild!.OwnerId == user.Id))));
    }

    public Task<IReadOnlyList<ServerEmoji>> EmojisAsync(ulong guildId, CancellationToken cancellationToken = default) => Task.FromResult<IReadOnlyList<ServerEmoji>>(
        (discord.GetGuild(guildId)?.Emotes ?? []).Where(emote => emote.IsAvailable != false).OrderBy(emote => emote.Name, StringComparer.OrdinalIgnoreCase)
            .Select(emote => new ServerEmoji(emote.ToString(), emote.Name)).ToArray());

    public bool IsEmoji(string? text) => SoundEmoji.IsValid(text);

    public async Task<TextChannel?> CreateChannelAsync(ulong guildId, string name, CancellationToken cancellationToken = default)
    {
        if (discord.GetGuild(guildId) is not { } guild)
            return null;
        try
        {
            var channel = await channels.FindOrCreateAsync(guild, name);
            return new TextChannel(channel.Id, channel.Name);
        }
        catch (Exception error) when (error is Discord.Net.HttpException or HttpRequestException or TimeoutException or InvalidOperationException)
        {
            return null;
        }
    }

    public async Task<TextChannel?> GroupVoteChannelAsync(ulong guildId, Guid groupId, CancellationToken cancellationToken = default) =>
        await polls.GroupChannelAsync(guildId, groupId) is { } id && discord.GetGuild(guildId)?.GetTextChannel(id) is { } channel
            ? new TextChannel(channel.Id, channel.Name) : null;

    public async Task RefreshPollMessageAsync(ulong guildId, Guid pollId, CancellationToken cancellationToken = default)
    {
        try
        {
            await polls.SyncAsync(pollId, guildId, cancellationToken);
        }
        catch (Exception error) when (error is Discord.Net.HttpException or TimeoutException or InvalidOperationException)
        {
            // The catch-up job retries posting; the vote itself is saved.
        }
    }

    public Task SyncBuyVotesAsync(ulong userId, CancellationToken cancellationToken = default) => polls.SyncBuyVotesAsync(userId, cancellationToken);

    public async Task<IReadOnlyCollection<ulong>> RolesAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default) =>
        await MemberAsync(guildId, userId, false, cancellationToken) is { } member ? [.. member.RoleIds] : [];

    public async Task<IReadOnlyDictionary<ulong, IReadOnlyList<ulong>>> RoleHoldersAsync(ulong guildId, IReadOnlyCollection<ulong> roleIds, CancellationToken cancellationToken = default)
    {
        var holders = roleIds.Distinct().ToDictionary(role => role, _ => new List<ulong>());
        try
        {
            if (await discord.Rest.GetGuildAsync(guildId) is { } guild)
                await foreach (var page in guild.GetUsersAsync().WithCancellation(cancellationToken))
                    foreach (var user in page.Where(user => !user.IsBot))
                        foreach (ulong role in user.RoleIds)
                            if (holders.TryGetValue(role, out var people))
                                people.Add(user.Id);
        }
        catch (Discord.Net.HttpException)
        {
            // Without the member list nobody is shown.
        }
        return holders.ToDictionary(entry => entry.Key, entry => (IReadOnlyList<ulong>)entry.Value);
    }

    public async Task<bool> SendGroupInviteAsync(ulong guildId, ulong memberId, string groupName, Guid token, CancellationToken cancellationToken = default) =>
        discord.GetGuild(guildId) is { } guild && await MemberAsync(guildId, memberId, false, cancellationToken) is { } member
        && await GroupInviteMessages.SendAsync(sender, member, guildId, guild.Name, groupName, token);

    public async Task<GroupChannelState> GroupPostsAsync(ulong guildId, Guid groupId, CancellationToken cancellationToken = default)
    {
        var route = (await notifications.GetEffectiveAsync(guildId, "group", groupId))?.Route;
        var channel = route is null ? null : discord.GetGuild(guildId)?.GetTextChannel(route.Channel());
        return new GroupChannelState(new GroupChannelPosts(route?.Enabled == true && channel is not null, channel?.Id, route?.Language ?? "en", route?.ReminderMinutes, route?.Updates ?? false,
            route?.Votes ?? true, route?.Episodes ?? true), channel?.Name, notifications.DefaultReminderMinutes);
    }

    public Task<string?> SaveGroupPostsAsync(ulong guildId, ulong userId, Guid groupId, GroupChannelPosts posts, bool create, CancellationToken cancellationToken = default) =>
        SavePostsAsync(guildId, userId, "group", groupId, new NotificationChange(posts.Enabled, create ? null : posts.ChannelId, create, Language: posts.Language,
            ReminderMinutes: posts.ReminderMinutes, ResetReminder: posts.ReminderMinutes is null, Updates: posts.Updates, Votes: posts.Votes, Episodes: posts.Episodes), cancellationToken);

    public async Task<EventChannelState?> EventPostsAsync(ulong guildId, ulong userId, Guid eventId, CancellationToken cancellationToken = default)
    {
        if (await MemberAsync(guildId, userId, false, cancellationToken) is not { } member || !await notifications.CanManageAsync(member, "event", eventId)
            || await notifications.GetEffectiveAsync(guildId, "event", eventId) is not { } effective)
            return null;
        var route = effective.Route;
        var channel = discord.GetGuild(guildId)?.GetTextChannel(route.Channel());
        return new EventChannelState(effective.Source == NotificationRouteSource.Own, effective.Target.GroupId is not null,
            new EventChannelPosts(route.Enabled && channel is not null, channel?.Id, route.Language, route.ReminderMinutes, route.Updates), channel?.Name, notifications.DefaultReminderMinutes);
    }

    public Task<string?> SaveEventPostsAsync(ulong guildId, ulong userId, Guid eventId, EventChannelPosts? posts, bool create, CancellationToken cancellationToken = default) =>
        SavePostsAsync(guildId, userId, "event", eventId, posts is null ? new NotificationChange(Inherit: true) : new NotificationChange(posts.Enabled, create ? null : posts.ChannelId, create,
            Language: posts.Language, ReminderMinutes: posts.ReminderMinutes, ResetReminder: posts.ReminderMinutes is null, Updates: posts.Updates), cancellationToken);

    private async Task<string?> SavePostsAsync(ulong guildId, ulong userId, string scope, Guid target, NotificationChange change, CancellationToken cancellationToken)
    {
        if (discord.GetGuild(guildId) is not { } guild || await MemberAsync(guildId, userId, true, cancellationToken) is not { } member)
            return "Notifications_Forbidden";
        try
        {
            await notifications.SaveAsync(guild, member, scope, target, change);
            return null;
        }
        catch (InvalidOperationException error)
        {
            return error.Message;
        }
        catch (Discord.Net.HttpException)
        {
            return "Notifications_ChannelError";
        }
    }

    public async Task<string?> TestGroupPostsAsync(ulong guildId, ulong userId, Guid groupId, CancellationToken cancellationToken = default)
    {
        if (await MemberAsync(guildId, userId, false, cancellationToken) is not { } member || !await notifications.CanManageAsync(member, "group", groupId))
            return "Notifications_Forbidden";
        if (await notifications.GetEffectiveAsync(guildId, "group", groupId) is not { Route: { Enabled: true } route } effective
            || discord.GetGuild(guildId)?.GetTextChannel(route.Channel()) is not { } channel)
            return "Notifications_ChooseChannel";
        try
        {
            await channel.SendMessageAsync(NotificationText.Get(route.Language, "Groups_TestMessage", Format.Sanitize(effective.Target.Title)), allowedMentions: AllowedMentions.None,
                options: new RequestOptions { CancelToken = cancellationToken });
            return null;
        }
        catch (Discord.Net.HttpException)
        {
            return "Notifications_ChannelError";
        }
    }

    private async Task<IGuildUser?> MemberAsync(ulong guildId, ulong userId, bool fresh, CancellationToken cancellationToken)
    {
        if (discord.GetGuild(guildId) is null)
            return null;
        var now = clock.GetUtcNow();
        var key = (guildId, userId);
        if (fresh || !members.TryGetValue(key, out var entry) || entry.Until <= now)
        {
            foreach (var old in members.Where(item => item.Value.Until <= now))
                members.TryRemove(old);
            var load = (now + MemberLifetime, new Lazy<Task<IGuildUser?>>(() => LoadAsync(guildId, userId)));
            entry = fresh ? members[key] = load : members.GetOrAdd(key, load);
        }
        try
        {
            return await entry.Member.Value.WaitAsync(cancellationToken);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            // A failed request to Discord isn't an answer: the next request asks again.
            members.TryRemove(new(key, entry));
            throw;
        }
    }

    private async Task<IGuildUser?> LoadAsync(ulong guildId, ulong userId)
    {
        try
        {
            var guild = await discord.Rest.GetGuildAsync(guildId);
            return guild is null ? null : await guild.GetUserAsync(userId);
        }
        catch (Discord.Net.HttpException error) when (error.DiscordCode == DiscordErrorCode.UnknownMember)
        {
            return null;
        }
    }
}
