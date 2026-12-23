using System.Globalization;
using System.Text.Json;
using HappyMix.Application.Abstractions.Looks;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Looks rented for coins in LookRentals, what they cost in LookSettings and LookPrices. They are paid for in CoinLedger.</summary>
internal sealed class SqliteLookStore(IDbContextFactory<HappyMixDbContext> factory) : ILookStore
{
    public async Task<LookSettings> GetSettingsAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<SettingsRow>($"SELECT * FROM LookSettings WHERE GuildId = {Id(guildId)}").ToListAsync(cancellationToken))
            .Select(row => new LookSettings(guildId, row.Enabled != 0, row.AdminsFree != 0, (int)row.BadgePrice, (int)row.NamePrice, (int)row.FramePrice,
                (int)row.MovingFramePrice, (int)row.EffectPrice, (int)row.FontPrice, (int)row.PlatePrice,
                row.MovingPictures != 0, (int)row.PictureMegabytes)).SingleOrDefault() ?? new LookSettings(guildId);
    }

    public async Task SaveSettingsAsync(LookSettings settings, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR REPLACE INTO LookSettings (GuildId, Enabled, AdminsFree, BadgePrice, NamePrice, FramePrice, MovingFramePrice, EffectPrice,
                FontPrice, PlatePrice, MovingPictures, PictureMegabytes)
            VALUES ({Id(settings.GuildId)}, {(settings.Enabled ? 1 : 0)}, {(settings.AdminsFree ? 1 : 0)}, {settings.BadgePrice}, {settings.NamePrice},
                {settings.FramePrice}, {settings.MovingFramePrice}, {settings.EffectPrice},
                {settings.FontPrice}, {settings.PlatePrice}, {(settings.MovingPictures ? 1 : 0)}, {settings.PictureMegabytes})
            """, cancellationToken);
    }

    public async Task<IReadOnlyList<LookPrice>> PricesAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<PriceRow>($"SELECT LookId, Price, Hidden, Goal FROM LookPrices WHERE GuildId = {Id(guildId)}").ToListAsync(cancellationToken))
            .Select(row => new LookPrice(row.LookId, (int?)row.Price, row.Hidden != 0, (int?)row.Goal)).ToArray();
    }

    public async Task SetPriceAsync(ulong guildId, LookPrice price, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT OR REPLACE INTO LookPrices (GuildId, LookId, Price, Hidden, Goal) VALUES ({Id(guildId)}, {price.LookId}, {price.Price}, {(price.Hidden ? 1 : 0)}, {price.Goal})", cancellationToken);
    }

    public async Task<IReadOnlyList<LookRental>> ListAsync(ulong? guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string? guild = guildId is { } id ? Id(id) : null;
        return (await db.Database.SqlQuery<RentalRow>($"""
                SELECT Id, GuildId, UserId, LookId, Price, StartedUtc, PaidUntilUtc, Renews, Worn, GivenBy FROM LookRentals
                WHERE EndedUtc IS NULL AND ({guild} IS NULL OR GuildId = {guild}) ORDER BY Id
                """).ToListAsync(cancellationToken))
            .Select(row => new LookRental(row.Id, Parse(row.GuildId), Parse(row.UserId), row.LookId, (int)row.Price, DateTimeOffset.FromUnixTimeSeconds(row.StartedUtc),
                row.PaidUntilUtc is { } until ? DateTimeOffset.FromUnixTimeSeconds(until) : null, row.Renews != 0, row.Worn != 0,
                row.GivenBy is { } by ? Parse(by) : null)).ToArray();
    }

    public async Task<LookPayment> AddAsync(LookRental rental, IReadOnlyCollection<string> sameKind, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        long? until = rental.PaidUntil?.ToUnixTimeSeconds();
        string? by = rental.GivenBy is { } giver ? Id(giver) : null;
        var added = await db.Database.SqlQuery<long>($"""
            INSERT INTO LookRentals (GuildId, UserId, LookId, Price, StartedUtc, PaidUntilUtc, Renews, Worn, GivenBy)
            VALUES ({Id(rental.GuildId)}, {Id(rental.UserId)}, {rental.LookId}, {rental.Price}, {rental.Started.ToUnixTimeSeconds()}, {until},
                {(rental.Renews ? 1 : 0)}, {(rental.Worn ? 1 : 0)}, {by})
            ON CONFLICT DO NOTHING RETURNING Id AS Value
            """).ToListAsync(cancellationToken);
        if (added is not [var id])
            return LookPayment.AlreadyThere;
        if (!await PayAsync(db, rental, rental.Price, rental.Started, cancellationToken))
            return LookPayment.TooPoor;
        if (rental.Worn)
            await TakeOffAsync(db, rental with { Id = id }, sameKind, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return LookPayment.Paid;
    }

    public async Task<bool> RenewAsync(LookRental rental, int price, DateTimeOffset until, DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (!await PayAsync(db, rental, price, at, cancellationToken))
            return false;
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE LookRentals SET PaidUntilUtc = {until.ToUnixTimeSeconds()}, Price = {price} WHERE Id = {rental.Id} AND EndedUtc IS NULL", cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return true;
    }

    public async Task ChangeAsync(LookRental rental, bool renews, bool worn, IReadOnlyCollection<string> sameKind, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE LookRentals SET Renews = {(renews ? 1 : 0)}, Worn = {(worn ? 1 : 0)} WHERE Id = {rental.Id} AND EndedUtc IS NULL", cancellationToken);
        if (worn)
            await TakeOffAsync(db, rental, sameKind, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    public async Task EndAsync(long rentalId, DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE LookRentals SET EndedUtc = {at.ToUnixTimeSeconds()} WHERE Id = {rentalId} AND EndedUtc IS NULL", cancellationToken);
    }

    /// <summary>One statement, so two spends at once can't both pass the balance check.</summary>
    private static async Task<bool> PayAsync(HappyMixDbContext db, LookRental rental, int price, DateTimeOffset at, CancellationToken cancellationToken)
    {
        if (price == 0)
            return true;
        string guild = Id(rental.GuildId), user = Id(rental.UserId);
        return await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO CoinLedger (GuildId, UserId, Amount, Kind, Note, ByUserId, AtUtc)
            SELECT {guild}, {user}, {-(long)price}, 'look', {rental.LookId}, NULL, {at.ToUnixTimeSeconds()}
            WHERE (SELECT COALESCE(SUM(Amount), 0) FROM CoinLedger WHERE GuildId = {guild} AND UserId = {user}) >= {price}
            """, cancellationToken) > 0;
    }

    private static Task<int> TakeOffAsync(HappyMixDbContext db, LookRental worn, IReadOnlyCollection<string> sameKind, CancellationToken cancellationToken)
    {
        string kind = JsonSerializer.Serialize(sameKind);
        return db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE LookRentals SET Worn = 0 WHERE GuildId = {Id(worn.GuildId)} AND UserId = {Id(worn.UserId)} AND Id <> {worn.Id} AND EndedUtc IS NULL
                AND LookId IN (SELECT value FROM json_each({kind}))
            """, cancellationToken);
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Parse(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);

    private sealed record SettingsRow(long Enabled, long AdminsFree, long BadgePrice, long NamePrice, long FramePrice, long MovingFramePrice, long EffectPrice, long FontPrice, long PlatePrice,
        long MovingPictures, long PictureMegabytes);
    private sealed record PriceRow(string LookId, long? Price, long Hidden, long? Goal);
    private sealed record RentalRow(long Id, string GuildId, string UserId, string LookId, long Price, long StartedUtc, long? PaidUntilUtc, long Renews, long Worn, string? GivenBy);
}
