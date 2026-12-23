using System.Globalization;
using System.Text.Json;
using HappyMix.Application.Abstractions.Inventory;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Steam inventories and prices in InventoryScans, InventoryItems, InventoryPieces, FloatPrices, MarketPrices, ItemPriceDays, InventorySnapshots, InventoryUsers, ExchangeRates, ItemIcons, PriceWatches and the item catalog (ItemTags, ItemTagNames, ItemNames, InventoryLanguageScans). Money is kept in cents.</summary>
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
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM InventoryPieces WHERE SteamId = {scan.SteamId} AND AppId = {app}", cancellationToken);
            foreach (var piece in items.SelectMany(item => item.Pieces))
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT OR REPLACE INTO InventoryPieces (SteamId, AppId, AssetId, MarketHashName, Wear, Pattern, Extras, Certificate)
                    VALUES ({scan.SteamId}, {app}, {piece.AssetId}, {piece.MarketHashName}, {piece.Wear}, {piece.Pattern}, {JsonSerializer.Serialize(piece.Extras)}, {piece.Certificate})
                    """, cancellationToken);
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

    public async Task<IReadOnlyList<ItemPiece>> PiecesAsync(IReadOnlyCollection<string> steamIds, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var pieces = new List<ItemPiece>();
        foreach (string steamId in steamIds.Distinct(StringComparer.Ordinal))
            pieces.AddRange((await db.Database.SqlQuery<PieceRow>($"SELECT AssetId, MarketHashName, Wear, Pattern, Extras, Certificate FROM InventoryPieces WHERE SteamId = {steamId}")
                .ToListAsync(cancellationToken)).Select(row => new ItemPiece(row.AssetId, row.MarketHashName, row.Wear, (int?)row.Pattern,
                    JsonSerializer.Deserialize<ItemExtra[]>(row.Extras) ?? []) { Certificate = row.Certificate }));
        return pieces;
    }

    public async Task<IReadOnlyList<FloatPrice>> FloatPricesAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<FloatPriceRow>($"SELECT MarketHashName, Wear, Cents, ListingId, CheckedUtc FROM FloatPrices").ToListAsync(cancellationToken))
            .Select(row => row.Price).ToArray();
    }

    public async Task<IReadOnlyList<FloatPrice>> DueFloatPricesAsync(DateTimeOffset before, int limit, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM FloatPrices WHERE NOT EXISTS (
                SELECT 1 FROM InventoryPieces WHERE InventoryPieces.MarketHashName = FloatPrices.MarketHashName AND InventoryPieces.Wear = FloatPrices.Wear)
            """, cancellationToken);
        return (await db.Database.SqlQuery<FloatPriceRow>($"""
            SELECT DISTINCT piece.MarketHashName, piece.Wear, price.Cents, price.ListingId, COALESCE(price.CheckedUtc, 0) AS CheckedUtc
            FROM InventoryPieces piece
            JOIN InventoryItems item ON item.SteamId = piece.SteamId AND item.AppId = piece.AppId AND item.MarketHashName = piece.MarketHashName AND item.Marketable = 1
            LEFT JOIN FloatPrices price ON price.MarketHashName = piece.MarketHashName AND price.Wear = piece.Wear
            WHERE piece.Wear IS NOT NULL AND COALESCE(price.CheckedUtc, 0) < {before.ToUnixTimeSeconds()}
            ORDER BY 5, 1, 2 LIMIT {limit}
            """).ToListAsync(cancellationToken)).Select(row => row.Price).ToArray();
    }

    public async Task SaveFloatPriceAsync(FloatPrice price, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO FloatPrices (MarketHashName, Wear, Cents, ListingId, CheckedUtc)
            VALUES ({price.MarketHashName}, {price.Wear}, {Cents(price.Price)}, {price.ListingId}, {price.CheckedAt.ToUnixTimeSeconds()})
            ON CONFLICT (MarketHashName, Wear) DO UPDATE SET Cents = excluded.Cents, ListingId = excluded.ListingId, CheckedUtc = excluded.CheckedUtc
            """, cancellationToken);
    }

    public async Task ForgetAccountsAsync(IReadOnlyCollection<string> keepSteamIds, CancellationToken cancellationToken = default)
    {
        var keep = keepSteamIds.ToHashSet(StringComparer.Ordinal);
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var known = await db.Database.SqlQuery<string>($"SELECT DISTINCT SteamId AS Value FROM InventoryScans").ToListAsync(cancellationToken);
        foreach (string steamId in known.Where(id => !keep.Contains(id)))
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM InventoryItems WHERE SteamId = {steamId}", cancellationToken);
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM InventoryPieces WHERE SteamId = {steamId}", cancellationToken);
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
        if (price.Price is not { } known)
            return;
        var day = DateOnly.FromDateTime(price.CheckedAt.UtcDateTime);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO ItemPriceDays (AppId, MarketHashName, Day, Cents) VALUES ({(int)price.Game}, {price.MarketHashName}, {Day(day)}, {Cents(known)})
            ON CONFLICT (AppId, MarketHashName, Day) DO UPDATE SET Cents = excluded.Cents
            """, cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM ItemPriceDays WHERE AppId = {(int)price.Game} AND MarketHashName = {price.MarketHashName} AND Day < {Day(day.AddDays(-Application.Inventory.PriceHistory.KeepDays))}
            """, cancellationToken);
    }

    public async Task<IReadOnlyList<ItemPriceDay>> PriceDaysAsync(IReadOnlyCollection<string> marketHashNames, DateOnly since, CancellationToken cancellationToken = default)
    {
        if (marketHashNames.Count == 0)
            return [];
        string names = System.Text.Json.JsonSerializer.Serialize(marketHashNames);
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<PriceDayRow>($"""
            SELECT AppId, MarketHashName, Day, Cents FROM ItemPriceDays
            WHERE AppId IN (570, 730) AND MarketHashName IN (SELECT value FROM json_each({names})) AND Day >= {Day(since)} ORDER BY Day
            """).ToListAsync(cancellationToken);
        return rows.Select(row => new ItemPriceDay((InventoryGame)row.AppId, row.MarketHashName, DateOnly.ParseExact(row.Day, "yyyy-MM-dd", CultureInfo.InvariantCulture),
            row.Cents / 100m)).ToArray();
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

    public async Task SaveCatalogAsync(InventoryGame game, string language, IReadOnlyCollection<InventoryItem> items, IReadOnlyCollection<TagName> tagNames,
        CancellationToken cancellationToken = default)
    {
        int app = (int)game;
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        foreach (var item in items.DistinctBy(item => item.MarketHashName))
        {
            if (language == "en")
            {
                await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM ItemTags WHERE AppId = {app} AND MarketHashName = {item.MarketHashName}",
                    cancellationToken);
                foreach (var tag in item.Tags.Distinct())
                    await db.Database.ExecuteSqlInterpolatedAsync($"""
                        INSERT OR IGNORE INTO ItemTags (AppId, MarketHashName, Category, Value) VALUES ({app}, {item.MarketHashName}, {tag.Category}, {tag.Value})
                        """, cancellationToken);
            }
            else
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO ItemNames (AppId, MarketHashName, Language, Name) VALUES ({app}, {item.MarketHashName}, {language}, {item.Name})
                    ON CONFLICT (AppId, MarketHashName, Language) DO UPDATE SET Name = excluded.Name
                    """, cancellationToken);
        }
        foreach (var tag in tagNames.Where(tag => tag.Game == game).DistinctBy(tag => (tag.Category, tag.Value)))
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO ItemTagNames (AppId, Category, Value, Language, Name, Color) VALUES ({app}, {tag.Category}, {tag.Value}, {language}, {tag.Name}, {tag.Color})
                ON CONFLICT (AppId, Category, Value, Language) DO UPDATE SET Name = excluded.Name, Color = COALESCE(excluded.Color, Color)
                """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    public async Task<ItemCatalog> CatalogAsync(string language, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var tags = await db.Database.SqlQuery<TagRow>($"SELECT AppId, MarketHashName, Category, Value FROM ItemTags").ToListAsync(cancellationToken);
        var names = language == "en" ? new List<NameRow>() : await db.Database.SqlQuery<NameRow>($"""
            SELECT AppId, MarketHashName, Name FROM ItemNames WHERE Language = {language}
            """).ToListAsync(cancellationToken);
        // English first, so the wanted language's names replace them where Steam gave one.
        var tagNames = await db.Database.SqlQuery<TagNameRow>($"""
            SELECT AppId, Category, Value, Language, Name, Color FROM ItemTagNames WHERE Language = 'en' OR Language = {language}
            ORDER BY CASE WHEN Language = 'en' THEN 0 ELSE 1 END
            """).ToListAsync(cancellationToken);
        var labels = new Dictionary<(InventoryGame, string, string), TagName>();
        foreach (var row in tagNames)
        {
            var key = ((InventoryGame)row.AppId, row.Category, row.Value);
            string? color = row.Color ?? labels.GetValueOrDefault(key)?.Color;
            labels[key] = new TagName(key.Item1, row.Category, row.Value, row.Language, row.Name, color);
        }
        return new ItemCatalog(
            tags.GroupBy(row => ((InventoryGame)row.AppId, row.MarketHashName))
                .ToDictionary(group => group.Key, group => (IReadOnlyList<ItemTag>)group.Select(row => new ItemTag(row.Category, row.Value)).ToArray()),
            names.ToDictionary(row => ((InventoryGame)row.AppId, row.MarketHashName), row => row.Name),
            labels);
    }

    public async Task<IReadOnlyList<KnownItem>> KnownItemsAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<KnownRow>($"""
            SELECT AppId, MarketHashName, MIN(Name) AS Name, MAX(Icon) AS Icon, MAX(Marketable) AS Marketable FROM InventoryItems GROUP BY AppId, MarketHashName
            """).ToListAsync(cancellationToken);
        return rows.Select(row => new KnownItem((InventoryGame)row.AppId, row.MarketHashName, row.Name, row.Icon, row.Marketable != 0)).ToArray();
    }

    public async Task<IReadOnlyList<(string SteamId, InventoryGame Game)>> UntranslatedAsync(string language, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<AccountRow>($"""
            SELECT DISTINCT i.SteamId, i.AppId FROM InventoryItems i
            LEFT JOIN ItemNames n ON n.AppId = i.AppId AND n.MarketHashName = i.MarketHashName AND n.Language = {language}
            WHERE n.Name IS NULL
            """).ToListAsync(cancellationToken);
        return rows.Select(row => (row.SteamId, (InventoryGame)row.AppId)).ToArray();
    }

    public async Task<IReadOnlyDictionary<(string SteamId, InventoryGame Game, string Language), DateTimeOffset>> LanguageScansAsync(
        CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<LanguageScanRow>($"SELECT SteamId, AppId, Language, CheckedUtc FROM InventoryLanguageScans")
            .ToListAsync(cancellationToken);
        return rows.ToDictionary(row => (row.SteamId, (InventoryGame)row.AppId, row.Language), row => DateTimeOffset.FromUnixTimeSeconds(row.CheckedUtc));
    }

    public async Task SaveLanguageScanAsync(string steamId, InventoryGame game, string language, DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO InventoryLanguageScans (SteamId, AppId, Language, CheckedUtc) VALUES ({steamId}, {(int)game}, {language}, {at.ToUnixTimeSeconds()})
            ON CONFLICT (SteamId, AppId, Language) DO UPDATE SET CheckedUtc = excluded.CheckedUtc
            """, cancellationToken);
    }

    private static long Cents(decimal value) => (long)Math.Round(value * 100m, MidpointRounding.AwayFromZero);
    private static long? Cents(decimal? value) => value is { } amount ? Cents(amount) : null;
    private static string Day(DateOnly day) => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Parse(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);

    private sealed record PieceRow(string AssetId, string MarketHashName, double? Wear, long? Pattern, string Extras, string? Certificate);

    private sealed record FloatPriceRow(string MarketHashName, double Wear, long? Cents, string? ListingId, long CheckedUtc)
    {
        public FloatPrice Price => new(MarketHashName, Wear, Cents is { } cents ? cents / 100m : null, ListingId, DateTimeOffset.FromUnixTimeSeconds(CheckedUtc));
    }

    private sealed record ScanRow(string SteamId, long AppId, long Status, long CheckedUtc, long ItemCount);
    private sealed record ItemRow(string SteamId, long AppId, string MarketHashName, string Name, string? Icon, long Count, long Marketable);
    private sealed record PriceDayRow(long AppId, string MarketHashName, string Day, long Cents);

    private sealed record PriceRow(long AppId, string MarketHashName, long? Cents, long CheckedUtc);
    private sealed record SnapshotRow(string UserId, string Day, long Cs2Cents, long Dota2Cents);
    private sealed record WatchRow(string Id, string UserId, string GuildId, long AppId, string MarketHashName, long TargetCents, long Currency, long CreatedUtc,
        long? NotifiedUtc);
    private sealed record RatesRow(long EurMicros, long UahMicros, long CheckedUtc);
    private sealed record IconRow(long AppId, string MarketHashName, string Icon);
    private sealed record TagRow(long AppId, string MarketHashName, string Category, string Value);
    private sealed record NameRow(long AppId, string MarketHashName, string Name);
    private sealed record TagNameRow(long AppId, string Category, string Value, string Language, string Name, string? Color);
    private sealed record KnownRow(long AppId, string MarketHashName, string Name, string? Icon, long Marketable);
    private sealed record AccountRow(string SteamId, long AppId);
    private sealed record LanguageScanRow(string SteamId, long AppId, string Language, long CheckedUtc);
}
