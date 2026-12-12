using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Guilds;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Watch;

/// <summary>A new episode to tell people about: the list's title, the episode, and who hears about it.</summary>
/// <param name="GroupName">The group whose list has the title; null for a personal list.</param>
public sealed record EpisodeRelease(WatchItem Item, MediaEpisode Episode, string? GroupName, IReadOnlyList<ulong> Audience);

/// <summary>
/// Finds new episodes of the series and anime on watchlists (planned or being watched) whose notice time has come, and
/// marks them told. A group's members hear about their group's titles; a personal list's owner hears about titles none of
/// their groups (with notices on) already follow. <paramref name="DefaultTimeZone"/> is used where a server has none.
/// </summary>
public sealed record CollectEpisodeReleasesCommand(string DefaultTimeZone) : ICommand<IReadOnlyList<EpisodeRelease>>;

/// <summary>Changes when a title on a list tells its people about new episodes. <paramref name="At"/> is "HH:mm" or empty.</summary>
public sealed record SetWatchNotifyCommand(GroupActor Actor, Guid GroupId, Guid ItemId, bool Off, int DelayDays, string? At) : ICommand<WatchNotify>;

public static class EpisodeNotices
{
    /// <summary>Episodes whose notice is older than this are skipped, so a bot that was away doesn't send a backlog.</summary>
    public static readonly TimeSpan Late = TimeSpan.FromDays(1);

    /// <summary>When a list hears about an episode: the release moved by the list's delay, at its chosen time (never before the release).</summary>
    public static DateTimeOffset NoticeAt(DateTimeOffset airsAt, WatchNotify notify, TimeZoneInfo zone)
    {
        var local = TimeZoneInfo.ConvertTime(airsAt, zone);
        var day = local.Date.AddDays(notify.DelayDays);
        var when = notify.AtMinute is { } minute ? day.AddMinutes(minute) : day + local.TimeOfDay;
        var at = new DateTimeOffset(when, zone.GetUtcOffset(when));
        return at < airsAt ? airsAt : at;
    }

    public static string? FormatAt(int? minute) => minute is { } value ? $"{value / 60:00}:{value % 60:00}" : null;

    public static int? ParseAt(string? text) =>
        TimeOnly.TryParseExact((text ?? "").Trim(), "H:mm", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var time)
            ? time.Hour * 60 + time.Minute : null;

    /// <summary>Who owns a personal list, from its id; null for a group's list.</summary>
    public static ulong? Owner(Guid groupId)
    {
        var bytes = groupId.ToByteArray();
        ulong user = BitConverter.ToUInt64(bytes, 8);
        return PersonalWatchlist.IsPersonal(groupId, user) ? user : null;
    }
}

internal sealed class WatchReleaseHandlers(IWatchStore store, IMediaCatalog catalog, IGuildGroupStore groups, IGuildSettingsStore settings, IClock clock) : ICommandHandler<CollectEpisodeReleasesCommand, IReadOnlyList<EpisodeRelease>>
{
    public async Task<Result<IReadOnlyList<EpisodeRelease>>> Handle(CollectEpisodeReleasesCommand command, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var items = await store.ListFollowedAsync(cancellationToken);
        var notify = await store.NotifyAsync(items.Select(item => item.Id), cancellationToken);
        WatchNotify Notify(WatchItem item) => notify.GetValueOrDefault(item.Id) ?? WatchNotify.Default;
        var on = items.Where(item => !Notify(item).Off).ToArray();

        var guildGroups = new Dictionary<ulong, IReadOnlyList<GuildGroup>>();
        var zones = new Dictionary<ulong, TimeZoneInfo>();
        foreach (ulong guild in on.Select(item => item.GuildId).Where(guild => guild != 0).Distinct())
        {
            guildGroups[guild] = await groups.ListAsync(guild);
            string zone = (await settings.GetAsync(guild, cancellationToken))?.TimeZoneId ?? command.DefaultTimeZone;
            zones[guild] = TimeZoneInfo.TryFindSystemTimeZoneById(zone, out var found) ? found : TimeZoneInfo.Utc;
        }
        var fallback = TimeZoneInfo.TryFindSystemTimeZoneById(command.DefaultTimeZone, out var defaultZone) ? defaultZone : TimeZoneInfo.Utc;

        // Who follows each title through a group (with notices on): they don't also hear about it from their own list.
        var throughGroups = new HashSet<(ulong User, string Source, string Id)>();
        var lists = new Dictionary<Guid, (string Name, IReadOnlyList<ulong> Members)>();
        foreach (var item in on.Where(item => item.GuildId != 0))
            if (guildGroups[item.GuildId].FirstOrDefault(group => group.Id == item.GroupId) is { } group)
            {
                lists[item.GroupId] = (group.Name, group.Members);
                foreach (ulong member in group.Members)
                    throughGroups.Add((member, item.Source!, item.ExternalId!));
            }

        var episodes = new Dictionary<MediaRef, IReadOnlyList<MediaEpisode>>();
        var releases = new List<EpisodeRelease>();
        foreach (var item in on)
        {
            IReadOnlyList<ulong> audience;
            string? groupName = null;
            if (item.GuildId == 0)
            {
                if (EpisodeNotices.Owner(item.GroupId) is not { } owner || throughGroups.Contains((owner, item.Source!, item.ExternalId!)))
                    continue;
                audience = [owner];
            }
            else if (lists.TryGetValue(item.GroupId, out var list))
                (groupName, audience) = list;
            else
                continue;

            var reference = new MediaRef(item.Source!, item.ExternalId!);
            if (!episodes.TryGetValue(reference, out var list2))
                episodes[reference] = list2 = await catalog.EpisodesAsync(reference, now.AddDays(-(WatchNotify.MaxDelayDays + 2)), now.AddDays(1), cancellationToken);
            var zone = item.GuildId == 0 ? fallback : zones[item.GuildId];
            foreach (var episode in list2)
            {
                var at = EpisodeNotices.NoticeAt(episode.AirsAt, Notify(item), zone);
                if (at > now || at < now - EpisodeNotices.Late || at < item.AddedAt)
                    continue;
                // An episode the list already got past (for series: an earlier season, or an earlier episode of this one).
                if (item.Kind == "series" && (episode.Season < item.Season || (episode.Season == item.Season && episode.Number < item.Episode)))
                    continue;
                if (await store.MarkSentAsync(item.Id, episode.Season, episode.Number, now, cancellationToken) && audience.Count > 0)
                    releases.Add(new EpisodeRelease(item, episode, groupName, audience));
            }
        }
        return Result.Success<IReadOnlyList<EpisodeRelease>>(releases);
    }
}
