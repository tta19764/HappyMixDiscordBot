using System.Globalization;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Abstractions.Watch;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Group watchlists in the WatchItems table (see migration AddDiscordVotesAndWatchlist).</summary>
internal sealed class SqliteWatchStore(IDbContextFactory<HappyMixDbContext> factory) : IWatchStore
{
    public async Task<IReadOnlyList<WatchItem>> ListAsync(ulong guildId, Guid groupId)
    {
        await using var db = await factory.CreateDbContextAsync();
        string guild = Id(guildId), group = groupId.ToString();
        return (await db.Database.SqlQuery<Row>($"SELECT * FROM WatchItems WHERE GuildId = {guild} AND GroupId = {group}").ToListAsync())
            .Select(ToItem).ToArray();
    }

    public async Task<WatchItem?> GetAsync(ulong guildId, Guid itemId)
    {
        await using var db = await factory.CreateDbContextAsync();
        string guild = Id(guildId), id = itemId.ToString();
        var row = await db.Database.SqlQuery<Row>($"SELECT * FROM WatchItems WHERE GuildId = {guild} AND Id = {id}").SingleOrDefaultAsync();
        return row is null ? null : ToItem(row);
    }

    public async Task<WatchItem> AddAsync(WatchItem item)
    {
        await using var db = await factory.CreateDbContextAsync();
        string group = item.GroupId.ToString();
        if (item.Source is { } source && item.ExternalId is { } external &&
            await db.Database.SqlQuery<Row>($"SELECT * FROM WatchItems WHERE GroupId = {group} AND Source = {source} AND ExternalId = {external}")
                .SingleOrDefaultAsync() is { } existing)
            return ToItem(existing);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO WatchItems (Id, GuildId, GroupId, Kind, Title, Url, ImageUrl, Source, ExternalId, Status, Season, Episode,
                PositionSeconds, AddedBy, AddedUtc, UpdatedUtc, FinishedUtc)
            VALUES ({item.Id.ToString()}, {Id(item.GuildId)}, {group}, {item.Kind}, {item.Title}, {item.Url}, {item.ImageUrl}, {item.Source},
                {item.ExternalId}, {(int)item.Status}, {item.Season}, {item.Episode}, {item.PositionSeconds}, {Id(item.AddedBy)},
                {item.AddedAt.ToUnixTimeSeconds()}, {item.UpdatedAt.ToUnixTimeSeconds()}, {item.FinishedAt?.ToUnixTimeSeconds()})
            """);
        return item;
    }

    public async Task SaveAsync(WatchItem item)
    {
        await using var db = await factory.CreateDbContextAsync();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE WatchItems SET Title = {item.Title}, Url = {item.Url}, ImageUrl = {item.ImageUrl}, Status = {(int)item.Status},
                Season = {item.Season}, Episode = {item.Episode}, PositionSeconds = {item.PositionSeconds},
                UpdatedUtc = {item.UpdatedAt.ToUnixTimeSeconds()}, FinishedUtc = {item.FinishedAt?.ToUnixTimeSeconds()}
            WHERE Id = {item.Id.ToString()} AND GuildId = {Id(item.GuildId)}
            """);
    }

    public async Task<bool> RemoveAsync(ulong guildId, Guid itemId)
    {
        await using var db = await factory.CreateDbContextAsync();
        string guild = Id(guildId), id = itemId.ToString();
        bool removed = await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM WatchItems WHERE GuildId = {guild} AND Id = {id}") == 1;
        if (removed)
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM WatchNotify WHERE ItemId = {id}; DELETE FROM WatchSent WHERE ItemId = {id};");
        return removed;
    }

    public async Task<IReadOnlyList<WatchItem>> ListFollowedAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<Row>($"""
                SELECT * FROM WatchItems WHERE Kind IN ('series', 'anime') AND Source IN ('tvmaze', 'anilist') AND ExternalId IS NOT NULL
                    AND Status IN ({(int)WatchStatus.Planned}, {(int)WatchStatus.Watching})
                """).ToListAsync(cancellationToken)).Select(ToItem).ToArray();
    }

    public async Task<IReadOnlyList<MediaRef>> ListCatalogedAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.SqlQuery<MediaRef>($"""
            SELECT DISTINCT Source, ExternalId FROM WatchItems WHERE Source IS NOT NULL AND ExternalId IS NOT NULL AND Status <> {(int)WatchStatus.Dropped}
            """).ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyDictionary<ulong, EpisodeDelivery>> DeliveriesAsync(IEnumerable<ulong> userIds, CancellationToken cancellationToken = default)
    {
        var wanted = userIds.ToHashSet();
        if (wanted.Count == 0)
            return new Dictionary<ulong, EpisodeDelivery>();
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<DeliveryRow>($"SELECT UserId, Mode, GuildId, PersonalMode FROM WatchDelivery").ToListAsync(cancellationToken))
            .Select(row => new EpisodeDelivery(ulong.Parse(row.UserId, CultureInfo.InvariantCulture),
                Enum.IsDefined((EpisodeDeliveryMode)row.Mode) ? (EpisodeDeliveryMode)row.Mode : EpisodeDeliveryMode.GroupChannel,
                row.GuildId is { } guild ? ulong.Parse(guild, CultureInfo.InvariantCulture) : null,
                Enum.IsDefined((PersonalEpisodeMode)row.PersonalMode) ? (PersonalEpisodeMode)row.PersonalMode : PersonalEpisodeMode.Bell))
            .Where(delivery => wanted.Contains(delivery.UserId)).ToDictionary(delivery => delivery.UserId);
    }

    public async Task SaveDeliveryAsync(EpisodeDelivery delivery, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO WatchDelivery (UserId, Mode, GuildId, PersonalMode) VALUES ({delivery.UserId.ToString(CultureInfo.InvariantCulture)}, {(int)delivery.Mode},
                {delivery.GuildId?.ToString(CultureInfo.InvariantCulture)}, {(int)delivery.Personal})
            ON CONFLICT(UserId) DO UPDATE SET Mode = excluded.Mode, GuildId = COALESCE(excluded.GuildId, WatchDelivery.GuildId),
                PersonalMode = excluded.PersonalMode
            """, cancellationToken);
    }

    public async Task<IReadOnlyDictionary<Guid, WatchNotify>> NotifyAsync(IEnumerable<Guid> itemIds, CancellationToken cancellationToken = default)
    {
        var wanted = itemIds.ToHashSet();
        if (wanted.Count == 0)
            return new Dictionary<Guid, WatchNotify>();
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<NotifyRow>($"SELECT ItemId, Off, DelayDays, AtMinute FROM WatchNotify").ToListAsync(cancellationToken))
            .Select(row => (Id: Guid.Parse(row.ItemId), Notify: new WatchNotify(row.Off != 0, row.DelayDays, row.AtMinute)))
            .Where(row => wanted.Contains(row.Id)).ToDictionary(row => row.Id, row => row.Notify);
    }

    public async Task SaveNotifyAsync(Guid itemId, WatchNotify notify, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO WatchNotify (ItemId, Off, DelayDays, AtMinute) VALUES ({itemId.ToString()}, {(notify.Off ? 1 : 0)}, {notify.DelayDays}, {notify.AtMinute})
            ON CONFLICT (ItemId) DO UPDATE SET Off = excluded.Off, DelayDays = excluded.DelayDays, AtMinute = excluded.AtMinute
            """, cancellationToken);
    }

    public async Task<bool> MarkSentAsync(Guid itemId, int season, int episode, DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR IGNORE INTO WatchSent (ItemId, Season, Episode, SentUtc) VALUES ({itemId.ToString()}, {season}, {episode}, {at.ToUnixTimeSeconds()})
            """, cancellationToken) == 1;
    }

    private static WatchItem ToItem(Row row) => new(Guid.Parse(row.Id), Parse(row.GuildId), Guid.Parse(row.GroupId), row.Kind, row.Title,
        row.Url, row.ImageUrl, row.Source, row.ExternalId, (WatchStatus)row.Status, row.Season, row.Episode, row.PositionSeconds,
        Parse(row.AddedBy), DateTimeOffset.FromUnixTimeSeconds(row.AddedUtc), DateTimeOffset.FromUnixTimeSeconds(row.UpdatedUtc),
        row.FinishedUtc is { } finished ? DateTimeOffset.FromUnixTimeSeconds(finished) : null);

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Parse(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);

    private sealed record DeliveryRow(string UserId, int Mode, string? GuildId, int PersonalMode);

    private sealed record NotifyRow(string ItemId, int Off, int DelayDays, int? AtMinute);

    private sealed record Row(string Id, string GuildId, string GroupId, string Kind, string Title, string? Url, string? ImageUrl,
        string? Source, string? ExternalId, int Status, int Season, int Episode, int? PositionSeconds, string AddedBy,
        long AddedUtc, long UpdatedUtc, long? FinishedUtc);
}
