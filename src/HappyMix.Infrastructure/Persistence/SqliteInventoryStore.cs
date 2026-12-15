using System.Globalization;
using HappyMix.Application.Abstractions.Inventory;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Steam inventories and prices in InventoryScans, InventoryItems, MarketPrices, InventorySnapshots, InventoryUsers, ExchangeRates, ItemIcons and PriceWatches. Money is kept in cents.</summary>
internal sealed class SqliteInventoryStore(IDbContextFactory<HappyMixDbContext> factory) : IInventoryStore
{
    public async Task SaveScanAsync(InventoryScan scan, IReadOnlyCollection<InventoryItem>? items, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        int app = (int)scan.Game;
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO InventoryScans (SteamId, AppId, Status, CheckedUtc, ItemCount) VALUES ({scan.SteamId}, {app}, {(int)scan.Status}, {scan.CheckedAt.ToUnixTimeSeconds()}, {scan.ItemCount})
            ON CONFLICT (SteamId, AppId) DO UPDATE SET Status = excluded.Status, CheckedUtc = excluded.CheckedUtc,
                ItemCount = CASE WHEN excluded.Status = 2 THEN ItemCount ELSE excluded.ItemCount END
            """, cancellationToken);
        if (items is not null)
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM InventoryItems WHERE SteamId = {scan.SteamId} AND AppId = {app}", cancellationToken);
            foreach (var item in items)
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO InventoryItems (SteamId, AppId, MarketHashName, Name, Icon, Count, Marketable)
                    VALUES ({scan.SteamId}, {app}, {item.MarketHashName}, {item.Name}, {item.IconUrl}, {item.Count}, {(item.Marketable ? 1 : 0)})
                    ON CONFLICT (SteamId, AppId, MarketHashName) DO UPDATE SET Count = Count + excluded.Count
                    """, cancellationToken);
        }
        await transaction.CommitAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<InventoryScan>> ScansAsync(IReadOnlyCollection<string> steamIds, CancellationToken cancellationToken = default)
    {
        if (steamIds.Count == 0)
            return [];
        var wanted = steamIds.ToHashSet(StringComparer.Ordinal);
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<ScanRow>($"SELECT SteamId, AppId, Status, CheckedUtc, ItemCount FROM InventoryScans").ToListAsync(cancellationToken);
        return rows.Where(row => wanted.Contains(row.SteamId))
            .Select(row => new InventoryScan(row.SteamId, (InventoryGame)row.AppId, (InventoryStatus)row.Status, DateTimeOffset.FromUnixTimeSeconds(row.CheckedUtc),
                (int)row.ItemCount)).ToArray();
    }

    public async Task<IReadOnlyList<InventoryItem>> ItemsAsync(IReadOnlyCollection<string> steamIds, CancellationToken cancellationToken = default)
    {
        if (steamIds.Count == 0)
            return [];
        var wanted = steamIds.ToHashSet(StringComparer.Ordinal);
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<ItemRow>($"SELECT SteamId, AppId, MarketHashName, Name, Icon, Count, Marketable FROM InventoryItems")
            .ToListAsync(cancellationToken);
        return rows.Where(row => wanted.Contains(row.SteamId))
            .Select(row => new InventoryItem(row.SteamId, (InventoryGame)row.AppId, row.MarketHashName, row.Name, row.Icon, (int)row.Count, row.Marketable != 0))
            .ToArray();
    }

    public async Task ForgetAccountsAsync(IReadOnlyCollection<string> keepSteamIds, CancellationToken cancellationToken = default)
    {
        var keep = keepSteamIds.ToHashSet(StringComparer.Ordinal);
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var known = await db.Database.SqlQuery<string>($"SELECT DISTINCT SteamId AS Value FROM InventoryScans").ToListAsync(cancellationToken);
        foreach (string steamId in known.Where(id => !keep.Contains(id)))
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM InventoryItems WHERE SteamId = {steamId}", cancellationToken);
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM InventoryScans WHERE SteamId = {steamId}", cancellationToken);
        }
    }

    public async Task<IReadOnlyList<MarketPrice>> PricesAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<PriceRow>($"SELECT AppId, MarketHashName, Cents, CheckedUtc FROM MarketPrices").ToListAsync(cancellationToken);
        return rows.Select(row => new MarketPrice((InventoryGame)row.AppId, row.MarketHashName, row.Cents is { } cents ? cents / 100m : null,
            DateTimeOffset.FromUnixTimeSeconds(row.CheckedUtc))).ToArray();
    }

    public async Task SavePriceAsync(MarketPrice price, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO MarketPrices (AppId, MarketHashName, Cents, CheckedUtc) VALUES ({(int)price.Game}, {price.MarketHashName}, {Cents(price.Price)}, {price.CheckedAt.ToUnixTimeSeconds()})
            ON CONFLICT (AppId, MarketHashName) DO UPDATE SET Cents = excluded.Cents, CheckedUtc = excluded.CheckedUtc
            """, cancellationToken);
    }

    public async Task SaveSnapshotAsync(InventorySnapshot snapshot, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO InventorySnapshots (UserId, Day, Cs2Cents, Dota2Cents) VALUES ({Id(snapshot.UserId)}, {Day(snapshot.Day)}, {Cents(snapshot.Cs2)}, {Cents(snapshot.Dota2)})
            ON CONFLICT (UserId, Day) DO UPDATE SET Cs2Cents = excluded.Cs2Cents, Dota2Cents = excluded.Dota2Cents
            """, cancellationToken);
    }

    public async Task<IReadOnlyList<InventorySnapshot>> SnapshotsAsync(IReadOnlyCollection<ulong> userIds, DateOnly since, CancellationToken cancellationToken = default)
    {
        if (userIds.Count == 0)
            return [];
        var wanted = userIds.Select(Id).ToHashSet(StringComparer.Ordinal);
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<SnapshotRow>($"SELECT UserId, Day, Cs2Cents, Dota2Cents FROM InventorySnapshots WHERE Day >= {Day(since)}")
            .ToListAsync(cancellationToken);
        return rows.Where(row => wanted.Contains(row.UserId))
            .Select(row => new InventorySnapshot(Parse(row.UserId), DateOnly.ParseExact(row.Day, "yyyy-MM-dd", CultureInfo.InvariantCulture),
                row.Cs2Cents / 100m, row.Dota2Cents / 100m))
            .OrderBy(snapshot => snapshot.Day).ToArray();
    }

    public async Task<IReadOnlySet<ulong>> SharedAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<string>($"SELECT UserId AS Value FROM InventoryUsers WHERE Shared = 1").ToListAsync(cancellationToken);
        return rows.Select(Parse).ToHashSet();
    }

    public async Task SetSharedAsync(ulong userId, bool isShared, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO InventoryUsers (UserId, Shared) VALUES ({Id(userId)}, {(isShared ? 1 : 0)})
            ON CONFLICT (UserId) DO UPDATE SET Shared = excluded.Shared
            """, cancellationToken);
    }

    public async Task<InventoryCurrency> CurrencyAsync(ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<long>($"SELECT Currency AS Value FROM InventoryUsers WHERE UserId = {Id(userId)}").ToListAsync(cancellationToken);
        return rows.Count > 0 && Enum.IsDefined((InventoryCurrency)rows[0]) ? (InventoryCurrency)rows[0] : InventoryCurrency.Usd;
    }

    public async Task SetCurrencyAsync(ulong userId, InventoryCurrency currency, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO InventoryUsers (UserId, Currency) VALUES ({Id(userId)}, {(int)currency})
            ON CONFLICT (UserId) DO UPDATE SET Currency = excluded.Currency
            """, cancellationToken);
    }

    public async Task<ExchangeRates?> RatesAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var row = await db.Database.SqlQuery<RatesRow>($"SELECT EurMicros, UahMicros, CheckedUtc FROM ExchangeRates WHERE Id = 1").FirstOrDefaultAsync(cancellationToken);
        return row is null ? null : new ExchangeRates(row.EurMicros / 1_000_000m, row.UahMicros / 1_000_000m, DateTimeOffset.FromUnixTimeSeconds(row.CheckedUtc));
    }

    public async Task SaveRatesAsync(ExchangeRates rates, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        long eur = (long)Math.Round(rates.EurPerUsd * 1_000_000m), uah = (long)Math.Round(rates.UahPerUsd * 1_000_000m);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO ExchangeRates (Id, EurMicros, UahMicros, CheckedUtc) VALUES (1, {eur}, {uah}, {rates.CheckedAt.ToUnixTimeSeconds()})
            ON CONFLICT (Id) DO UPDATE SET EurMicros = excluded.EurMicros, UahMicros = excluded.UahMicros, CheckedUtc = excluded.CheckedUtc
            """, cancellationToken);
    }

    public async Task<IReadOnlyDictionary<(InventoryGame Game, string MarketHashName), string>> IconsAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<IconRow>($"SELECT AppId, MarketHashName, Icon FROM ItemIcons").ToListAsync(cancellationToken);
        return rows.ToDictionary(row => ((InventoryGame)row.AppId, row.MarketHashName), row => row.Icon);
    }

    public async Task SaveIconAsync(InventoryGame game, string marketHashName, string icon, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO ItemIcons (AppId, MarketHashName, Icon) VALUES ({(int)game}, {marketHashName}, {icon})
            ON CONFLICT (AppId, MarketHashName) DO UPDATE SET Icon = excluded.Icon
            """, cancellationToken);
    }

    public async Task<IReadOnlyList<PriceWatch>> WatchesAsync(ulong? userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = userId is { } user
            ? await db.Database.SqlQuery<WatchRow>($"SELECT * FROM PriceWatches WHERE UserId = {Id(user)}").ToListAsync(cancellationToken)
            : await db.Database.SqlQuery<WatchRow>($"SELECT * FROM PriceWatches").ToListAsync(cancellationToken);
        return rows.Select(row => new PriceWatch(Guid.Parse(row.Id, CultureInfo.InvariantCulture), Parse(row.UserId), Parse(row.GuildId), (InventoryGame)row.AppId,
                row.MarketHashName, row.TargetCents / 100m, DateTimeOffset.FromUnixTimeSeconds(row.CreatedUtc),
                row.NotifiedUtc is { } notified ? DateTimeOffset.FromUnixTimeSeconds(notified) : null) { Currency = (InventoryCurrency)row.Currency })
            .OrderBy(watch => watch.CreatedAt).ToArray();
    }

    public async Task SaveWatchAsync(PriceWatch watch, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO PriceWatches (Id, UserId, GuildId, AppId, MarketHashName, TargetCents, Currency, CreatedUtc, NotifiedUtc)
            VALUES ({watch.Id.ToString("D")}, {Id(watch.UserId)}, {Id(watch.GuildId)}, {(int)watch.Game}, {watch.MarketHashName}, {Cents(watch.Target)},
                {(int)watch.Currency}, {watch.CreatedAt.ToUnixTimeSeconds()}, {watch.NotifiedAt?.ToUnixTimeSeconds()})
            ON CONFLICT (Id) DO UPDATE SET GuildId = excluded.GuildId, TargetCents = excluded.TargetCents, Currency = excluded.Currency,
                NotifiedUtc = excluded.NotifiedUtc
            """, cancellationToken);
    }

    public async Task<bool> RemoveWatchAsync(ulong userId, Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM PriceWatches WHERE Id = {id.ToString("D")} AND UserId = {Id(userId)}", cancellationToken) > 0;
    }

    private static long Cents(decimal value) => (long)Math.Round(value * 100m, MidpointRounding.AwayFromZero);
    private static long? Cents(decimal? value) => value is { } amount ? Cents(amount) : null;
    private static string Day(DateOnly day) => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Parse(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);

    private sealed record ScanRow(string SteamId, long AppId, long Status, long CheckedUtc, long ItemCount);
    private sealed record ItemRow(string SteamId, long AppId, string MarketHashName, string Name, string? Icon, long Count, long Marketable);
    private sealed record PriceRow(long AppId, string MarketHashName, long? Cents, long CheckedUtc);
    private sealed record SnapshotRow(string UserId, string Day, long Cs2Cents, long Dota2Cents);
    private sealed record WatchRow(string Id, string UserId, string GuildId, long AppId, string MarketHashName, long TargetCents, long Currency, long CreatedUtc,
        long? NotifiedUtc);
    private sealed record RatesRow(long EurMicros, long UahMicros, long CheckedUtc);
    private sealed record IconRow(long AppId, string MarketHashName, string Icon);
}
