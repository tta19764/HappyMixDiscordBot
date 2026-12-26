using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Watch;
using HappyMix.Bot.Services;
using HappyMix.Infrastructure.PandaScore;
using MediatR;
using Microsoft.Extensions.Options;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>
/// Every 30 minutes, tells people about new episodes of the series and anime on their watchlists: each member of a group
/// whose list has the title, and the owner of a personal list that no group of theirs already covers. Each person chooses
/// how, separately for group lists (<see cref="EpisodeDeliveryMode"/>: mentioned in one post in the group's channel, the
/// default; a Discord DM; or nothing) and for their personal list (<see cref="PersonalEpisodeMode"/>: the dashboard bell,
/// the default; the bell and a DM; or nothing). Everyone not off also gets a dashboard bell notice.
/// Each list chooses how long after the release it hears (for a later dub, say).
/// </summary>
[DisallowConcurrentExecution]
internal sealed partial class WatchReleasesJob(DiscordSocketClient discord, ISender sender, IWatchStore store, EventNotificationSettings groupChannels, IOptions<CommunityDefaults> community,
    IOptions<PandaScoreOptions> zones, DashboardNotices notices, ILogger<WatchReleasesJob> logger) : IJob
{
    public async Task Execute(IJobExecutionContext context)
    {
        var cancel = context.CancellationToken;
        if (discord.ConnectionState != ConnectionState.Connected)
            return;
        var releases = await sender.Send(new CollectEpisodeReleasesCommand(zones.Value.TimeZoneId), cancel);
        if (releases.IsFailure)
            return;
        string language = community.Value.LanguageCode;
        var deliveries = await store.DeliveriesAsync(releases.Value.SelectMany(release => release.Audience).Distinct(), cancel);
        var told = new HashSet<(ulong User, string? Source, string? Id, int Season, int Episode)>();
        foreach (var release in releases.Value)
        {
            var item = release.Item;
            string episode = item.Kind == "series"
                ? NotificationText.Get(language, "Watch_EpisodeSeries", release.Episode.Season, release.Episode.Number)
                : NotificationText.Get(language, "Watch_EpisodeAnime", release.Episode.Number);
            string where = release.GroupName is { } group
                ? NotificationText.Get(language, "Watch_ReleaseGroup", Format.Sanitize(group), Format.Sanitize(discord.GetGuild(item.GuildId)?.Name ?? ""))
                : NotificationText.Get(language, "Watch_ReleaseMine");
            var poster = Poster(item);
            string link = poster is null && item.Url is { } url ? $"\n<{url}>" : "";
            string text = NotificationText.Get(language, "Watch_ReleaseDm", Format.Sanitize(item.Title), episode, where) + link;
            var mention = new List<ulong>();
            var tell = new List<(ulong Guild, ulong User)>();
            var written = new HashSet<ulong>();
            foreach (ulong user in release.Audience)
            {
                if (!told.Add((user, item.Source, item.ExternalId, release.Episode.Season, release.Episode.Number)))
                    continue;
                var delivery = deliveries.GetValueOrDefault(user) ?? new EpisodeDelivery(user);
                bool personal = item.GuildId == 0;
                if (personal ? delivery.Personal == PersonalEpisodeMode.Off : delivery.Mode == EpisodeDeliveryMode.Off)
                    continue;
                if (personal ? delivery.Personal == PersonalEpisodeMode.DmAndBell : delivery.Mode == EpisodeDeliveryMode.Dm)
                {
                    if (await SendAsync(user, text, poster, cancel))
                        written.Add(user);
                }
                else if (!personal)
                    mention.Add(user);
                // A personal list has no server: its bell is the one where the person chose, or else the first they share with the bot.
                ulong guild = item.GuildId != 0 ? item.GuildId
                    : delivery.GuildId is { } chosen && discord.GetGuild(chosen)?.GetUser(user) is not null ? chosen
                    : discord.Guilds.OrderBy(server => server.Id).FirstOrDefault(server => server.GetUser(user) is not null)?.Id ?? 0;
                if (guild != 0)
                    tell.Add((guild, user));
            }
            if (mention.Count > 0 && release.GroupName is { } groupName
                && await PostToGroupAsync(item, NotificationText.Get(language, "Watch_ReleaseChannel", Format.Sanitize(item.Title), episode,
                    Format.Sanitize(groupName), string.Join(' ', mention.Select(user => MentionUtils.MentionUser(user))))
                    + link, poster, mention, cancel))
                written.UnionWith(mention);
            // Whom Discord told, in a message or by name in the group's channel, the phone doesn't tell again unless they want that.
            foreach (var (guild, user) in tell)
                await notices.AddAsync(guild, user, "EpisodeOut", [item.Title, episode],
                    item.GuildId != 0 ? $"/groups/{item.GuildId}/{item.GroupId}#watchlist" : $"/profile/{guild}/watch#watchlist",
                    $"episode:{item.Id:N}:{release.Episode.Season}:{release.Episode.Number}", true, null, written, cancel);
        }
    }

    /// <summary>The title with its poster, which opens its page; null when there is no poster.</summary>
    internal static Embed? Poster(WatchItem item) => DiscordMatchAnnouncementPublisher.Picture(item.ImageUrl) is not { } picture ? null
        : new EmbedBuilder().WithTitle(Format.Sanitize(item.Title)).WithUrl(DiscordMatchAnnouncementPublisher.Picture(item.Url)).WithThumbnailUrl(picture).Build();

    /// <summary>One post in the group's notification channel, pinging only the people who chose it; no channel, no post.</summary>
    private async Task<bool> PostToGroupAsync(WatchItem item, string text, Embed? poster, List<ulong> people, CancellationToken cancellationToken)
    {
        if (await groupChannels.GetEffectiveAsync(item.GuildId, "group", item.GroupId) is not { Route: { Enabled: true, Episodes: true } route })
            return false;
        ulong channelId = route.Channel();
        if (discord.GetChannel(channelId) is not IMessageChannel channel)
            return false;
        try
        {
            await channel.SendMessageAsync(text, embed: poster, allowedMentions: new AllowedMentions { UserIds = people },
                options: new RequestOptions { CancelToken = cancellationToken });
            return true;
        }
        catch (Discord.Net.HttpException error)
        {
            LogChannelNotSent(logger, channelId, error);
            return false;
        }
    }

    private async Task<bool> SendAsync(ulong recipient, string text, Embed? poster, CancellationToken cancellationToken)
    {
        try
        {
            var user = await discord.Rest.GetUserAsync(recipient, new RequestOptions { CancelToken = cancellationToken });
            if (user is null)
                return false;
            var channel = await user.CreateDMChannelAsync(new RequestOptions { CancelToken = cancellationToken });
            await channel.SendMessageAsync(text, embed: poster, allowedMentions: AllowedMentions.None, options: new RequestOptions { CancelToken = cancellationToken });
            return true;
        }
        catch (Discord.Net.HttpException error)
        {
            LogNotSent(logger, recipient, error);
            return false;
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Episode notice couldn't be posted in channel {ChannelId}")]
    private static partial void LogChannelNotSent(ILogger logger, ulong channelId, Exception error);

    [LoggerMessage(Level = LogLevel.Information, Message = "Episode notice couldn't reach user {UserId}; their DMs may be closed")]
    private static partial void LogNotSent(ILogger logger, ulong userId, Exception error);
}
