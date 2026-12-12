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
/// how (<see cref="EpisodeDeliveryMode"/>): a bell notice on the dashboard (the default), a Discord DM as well, or nothing.
/// Each list chooses how long after the release it hears (for a later dub, say).
/// </summary>
[DisallowConcurrentExecution]
internal sealed partial class WatchReleasesJob(DiscordSocketClient discord, ISender sender, IWatchStore store, IOptions<CommunityDefaults> community,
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
            string text = NotificationText.Get(language, "Watch_ReleaseDm", Format.Sanitize(item.Title), episode, where)
                + (item.Url is { } url ? $"\n<{url}>" : "");
            foreach (ulong user in release.Audience)
            {
                if (!told.Add((user, item.Source, item.ExternalId, release.Episode.Season, release.Episode.Number)))
                    continue;
                var delivery = deliveries.GetValueOrDefault(user) ?? new EpisodeDelivery(user);
                if (delivery.Mode == EpisodeDeliveryMode.Off)
                    continue;
                if (delivery.Mode == EpisodeDeliveryMode.DmAndBell)
                    await SendAsync(user, text, cancel);
                // A personal list has no server: its bell is the one where the person chose, or else the first they share with the bot.
                ulong guild = item.GuildId != 0 ? item.GuildId
                    : delivery.GuildId is { } chosen && discord.GetGuild(chosen)?.GetUser(user) is not null ? chosen
                    : discord.Guilds.OrderBy(server => server.Id).FirstOrDefault(server => server.GetUser(user) is not null)?.Id ?? 0;
                if (guild != 0)
                    await notices.AddAsync(guild, user, "EpisodeOut", [item.Title, episode],
                        item.GuildId != 0 ? $"/groups/{item.GuildId}/{item.GroupId}#watchlist" : $"/profile/{guild}/watch#watchlist",
                        $"episode:{item.Id:N}:{release.Episode.Season}:{release.Episode.Number}", cancel);
            }
        }
    }

    private async Task SendAsync(ulong recipient, string text, CancellationToken cancellationToken)
    {
        try
        {
            var user = await discord.Rest.GetUserAsync(recipient, new RequestOptions { CancelToken = cancellationToken });
            if (user is null)
                return;
            var channel = await user.CreateDMChannelAsync(new RequestOptions { CancelToken = cancellationToken });
            await channel.SendMessageAsync(text, allowedMentions: AllowedMentions.None, options: new RequestOptions { CancelToken = cancellationToken });
        }
        catch (Discord.Net.HttpException error)
        {
            LogNotSent(logger, recipient, error);
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Episode notice couldn't reach user {UserId}; their DMs may be closed")]
    private static partial void LogNotSent(ILogger logger, ulong userId, Exception error);
}
