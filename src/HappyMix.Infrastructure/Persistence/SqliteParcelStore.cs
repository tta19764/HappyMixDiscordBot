using System.Globalization;
using System.Text.Json;
using HappyMix.Application.Abstractions.Parcels;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Parcels in Parcels (what Nova Poshta said is JSON in State) and members' access and choices in ParcelUsers.</summary>
internal sealed class SqliteParcelStore(IDbContextFactory<HappyMixDbContext> factory) : IParcelStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<IReadOnlyList<Parcel>> ListAsync(ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<Row>($"SELECT Id, UserId, GuildId, Number, Label, Phone, ByKey, AddedUtc, ChangedUtc, CheckedUtc, State FROM Parcels WHERE UserId = {Text(userId)} AND Removed = 0")
            .ToListAsync(cancellationToken);
        return rows.Select(Read).ToArray();
    }

    public async Task<Parcel?> FindAsync(ulong userId, Guid id, CancellationToken cancellationToken = default) =>
        (await ListAsync(userId, cancellationToken)).FirstOrDefault(parcel => parcel.Id == id);

    public async Task<ParcelRoad?> RoadAsync(Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<string>($"SELECT Road AS Value FROM Parcels WHERE Id = {Text(id)} AND Road IS NOT NULL").ToListAsync(cancellationToken);
        return rows.Count == 0 ? null : JsonSerializer.Deserialize<ParcelRoad>(rows[0], Json);
    }

    public async Task SaveRoadAsync(Guid id, ParcelRoad road, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE Parcels SET Road = {JsonSerializer.Serialize(road, Json)} WHERE Id = {Text(id)}", cancellationToken);
    }

    public async Task<IReadOnlyList<Parcel>> OnTheWayAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<Row>($"SELECT Id, UserId, GuildId, Number, Label, Phone, ByKey, AddedUtc, ChangedUtc, CheckedUtc, State FROM Parcels WHERE Removed = 0 AND Phase <> {(int)ParcelPhase.Received} ORDER BY AddedUtc")
            .ToListAsync(cancellationToken);
        return rows.Select(Read).ToArray();
    }

    public async Task<IReadOnlySet<string>> RemovedAsync(ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<string>($"SELECT Number AS Value FROM Parcels WHERE UserId = {Text(userId)} AND Removed = 1").ToListAsync(cancellationToken))
            .ToHashSet(StringComparer.Ordinal);
    }

    public async Task<bool> AddAsync(Parcel parcel, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO Parcels (Id, UserId, GuildId, Number, Label, Phone, ByKey, Removed, AddedUtc, ChangedUtc, CheckedUtc, Phase, State)
            VALUES ({Text(parcel.Id)}, {Text(parcel.UserId)}, {Text(parcel.GuildId)}, {parcel.Number}, {parcel.Label}, {parcel.Phone}, {(parcel.ByKey ? 1 : 0)}, 0,
                {parcel.AddedAt.ToUnixTimeSeconds()}, {parcel.ChangedAt.ToUnixTimeSeconds()}, {parcel.CheckedAt?.ToUnixTimeSeconds()}, {(int)parcel.State.Phase}, {JsonSerializer.Serialize(parcel.State, Json)})
            ON CONFLICT (UserId, Number) DO UPDATE SET Removed = 0, GuildId = excluded.GuildId, Label = excluded.Label, Phone = excluded.Phone, ByKey = excluded.ByKey,
                AddedUtc = excluded.AddedUtc, ChangedUtc = excluded.ChangedUtc, CheckedUtc = excluded.CheckedUtc, Phase = excluded.Phase, State = excluded.State
            WHERE Removed = 1
            """, cancellationToken) > 0;
    }

    public async Task SaveStateAsync(Guid id, ParcelState state, DateTimeOffset changedAt, DateTimeOffset checkedAt, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE Parcels SET Phase = {(int)state.Phase}, State = {JsonSerializer.Serialize(state, Json)}, ChangedUtc = {changedAt.ToUnixTimeSeconds()},
                CheckedUtc = {checkedAt.ToUnixTimeSeconds()} WHERE Id = {Text(id)}
            """, cancellationToken);
    }

    public async Task<bool> SetLabelAsync(ulong userId, Guid id, string? label, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE Parcels SET Label = {label} WHERE Id = {Text(id)} AND UserId = {Text(userId)}", cancellationToken) > 0;
    }

    public async Task<bool> SetPhoneAsync(ulong userId, Guid id, string? phone, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE Parcels SET Phone = {phone} WHERE Id = {Text(id)} AND UserId = {Text(userId)}", cancellationToken) > 0;
    }

    public async Task<bool> SetRemovedAsync(ulong userId, Guid id, bool removed, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE Parcels SET Removed = {(removed ? 1 : 0)} WHERE Id = {Text(id)} AND UserId = {Text(userId)}", cancellationToken) > 0;
    }

    public async Task PruneAsync(DateTimeOffset before, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM Parcels WHERE ChangedUtc < {before.ToUnixTimeSeconds()} AND (Removed = 1 OR Phase IN ({(int)ParcelPhase.Received}, {(int)ParcelPhase.NotFound}))
            """, cancellationToken);
    }

    public async Task<ParcelAccess?> AccessAsync(ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<UserRow>($"SELECT UserId, GuildId, Phone, ApiKey, KeyRejected, KeyCheckedUtc, News, Dm, Bell FROM ParcelUsers WHERE UserId = {Text(userId)}")
            .ToListAsync(cancellationToken)).Select(Read).FirstOrDefault();
    }

    public async Task<IReadOnlyList<ParcelAccess>> AccessesAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<UserRow>($"SELECT UserId, GuildId, Phone, ApiKey, KeyRejected, KeyCheckedUtc, News, Dm, Bell FROM ParcelUsers").ToListAsync(cancellationToken))
            .Select(Read).ToArray();
    }

    public async Task SaveAccessPhoneAsync(ulong userId, ulong guildId, string? phone, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO ParcelUsers (UserId, GuildId, Phone) VALUES ({Text(userId)}, {Text(guildId)}, {phone})
            ON CONFLICT (UserId) DO UPDATE SET GuildId = excluded.GuildId, Phone = excluded.Phone
            """, cancellationToken);
    }

    public async Task SaveAccessKeyAsync(ulong userId, ulong guildId, string? key, DateTimeOffset? checkedAt, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO ParcelUsers (UserId, GuildId, ApiKey, KeyCheckedUtc) VALUES ({Text(userId)}, {Text(guildId)}, {key}, {checkedAt?.ToUnixTimeSeconds()})
            ON CONFLICT (UserId) DO UPDATE SET GuildId = excluded.GuildId, ApiKey = excluded.ApiKey, KeyRejected = 0, KeyCheckedUtc = excluded.KeyCheckedUtc
            """, cancellationToken);
    }

    public async Task SaveKeyCheckAsync(ulong userId, string key, bool rejected, DateTimeOffset checkedAt, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE ParcelUsers SET KeyRejected = {(rejected ? 1 : 0)}, KeyCheckedUtc = {checkedAt.ToUnixTimeSeconds()} WHERE UserId = {Text(userId)} AND ApiKey = {key}
            """, cancellationToken);
    }

    public async Task SaveNewsAsync(ulong userId, ulong guildId, ParcelNews news, bool dm, bool bell, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO ParcelUsers (UserId, GuildId, News, Dm, Bell) VALUES ({Text(userId)}, {Text(guildId)}, {(int)news}, {(dm ? 1 : 0)}, {(bell ? 1 : 0)})
            ON CONFLICT (UserId) DO UPDATE SET GuildId = excluded.GuildId, News = excluded.News, Dm = excluded.Dm, Bell = excluded.Bell
            """, cancellationToken);
    }

    private static string Text(ulong id) => id.ToString(CultureInfo.InvariantCulture);

    private static string Text(Guid id) => id.ToString("D");

    private static DateTimeOffset At(long seconds) => DateTimeOffset.FromUnixTimeSeconds(seconds);

    private static Parcel Read(Row row) => new(Guid.Parse(row.Id), ulong.Parse(row.UserId, CultureInfo.InvariantCulture), ulong.Parse(row.GuildId, CultureInfo.InvariantCulture),
        row.Number, row.Label, row.Phone, row.ByKey != 0, At(row.AddedUtc), At(row.ChangedUtc), row.CheckedUtc is { } at ? At(at) : null,
        JsonSerializer.Deserialize<ParcelState>(row.State, Json) ?? ParcelState.Unknown);

    private static ParcelAccess Read(UserRow row) => new(ulong.Parse(row.UserId, CultureInfo.InvariantCulture), ulong.Parse(row.GuildId, CultureInfo.InvariantCulture), row.Phone, row.ApiKey,
        row.KeyRejected != 0, row.KeyCheckedUtc is { } at ? At(at) : null, (ParcelNews)row.News, row.Dm != 0, row.Bell != 0);

    private sealed record Row(string Id, string UserId, string GuildId, string Number, string? Label, string? Phone, long ByKey, long AddedUtc, long ChangedUtc, long? CheckedUtc, string State);

    private sealed record UserRow(string UserId, string GuildId, string? Phone, string? ApiKey, long KeyRejected, long? KeyCheckedUtc, long News, long Dm, long Bell);
}
