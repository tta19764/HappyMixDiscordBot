using System.Globalization;
using HappyMix.Application.Abstractions.Places;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Places (Places), visits (PlaceVisits, days as 2026-12-24) and who was there too (PlaceCompanions, HasLeft for those who removed themselves).</summary>
internal sealed class SqlitePlaceStore(IDbContextFactory<HappyMixDbContext> factory) : IPlaceStore
{
    public async Task<IReadOnlyList<Place>> PlacesAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<PlaceRow>($"SELECT Id, AddedBy, Name, Kind, Price, Latitude, Longitude, Link FROM Places WHERE GuildId = {Id(guildId)} ORDER BY Name")
            .ToListAsync(cancellationToken)).Select(row => Read(guildId, row)).ToArray();
    }

    public async Task<Place?> FindPlaceAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<PlaceRow>($"SELECT Id, AddedBy, Name, Kind, Price, Latitude, Longitude, Link FROM Places WHERE GuildId = {Id(guildId)} AND Id = {id.ToString()}")
            .ToListAsync(cancellationToken);
        return rows is [var row, ..] ? Read(guildId, row) : null;
    }

    public async Task SavePlaceAsync(Place place, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO Places (Id, GuildId, AddedBy, Name, Kind, Price, Latitude, Longitude, Link)
            VALUES ({place.Id.ToString()}, {Id(place.GuildId)}, {Id(place.AddedBy)}, {place.Name}, {place.Kind.ToString()}, {place.Price}, {place.Latitude}, {place.Longitude}, {place.Link})
            ON CONFLICT (Id) DO UPDATE SET Name = excluded.Name, Kind = excluded.Kind, Price = excluded.Price, Latitude = excluded.Latitude, Longitude = excluded.Longitude,
                Link = excluded.Link
            """, cancellationToken);
    }

    public async Task RemovePlaceAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var change = await db.Database.BeginTransactionAsync(cancellationToken);
        string key = id.ToString();
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM PlaceCompanions WHERE VisitId IN (SELECT Id FROM PlaceVisits WHERE PlaceId = {key})", cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM PlaceVisits WHERE PlaceId = {key}", cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM Places WHERE GuildId = {Id(guildId)} AND Id = {key}", cancellationToken);
        await change.CommitAsync(cancellationToken);
    }

    public Task<IReadOnlyList<PlaceVisit>> VisitsAsync(ulong guildId, CancellationToken cancellationToken = default) => ReadVisitsAsync(guildId, null, cancellationToken);

    public async Task<PlaceVisit?> FindVisitAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default) =>
        (await ReadVisitsAsync(guildId, id.ToString(), cancellationToken)) is [var visit, ..] ? visit : null;

    public async Task SaveVisitAsync(PlaceVisit visit, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var change = await db.Database.BeginTransactionAsync(cancellationToken);
        string key = visit.Id.ToString();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO PlaceVisits (Id, PlaceId, UserId, Day, Stars, Text)
            VALUES ({key}, {visit.PlaceId.ToString()}, {Id(visit.UserId)}, {Day(visit.Day)}, {visit.Stars}, {visit.Text})
            ON CONFLICT (Id) DO UPDATE SET Day = excluded.Day, Stars = excluded.Stars, Text = excluded.Text
            """, cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM PlaceCompanions WHERE VisitId = {key} AND HasLeft = 0", cancellationToken);
        foreach (ulong member in visit.With)
            await db.Database.ExecuteSqlInterpolatedAsync($"INSERT OR IGNORE INTO PlaceCompanions (VisitId, UserId) VALUES ({key}, {Id(member)})", cancellationToken);
        await change.CommitAsync(cancellationToken);
    }

    public async Task RemoveVisitAsync(Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var change = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM PlaceCompanions WHERE VisitId = {id.ToString()}", cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM PlaceVisits WHERE Id = {id.ToString()}", cancellationToken);
        await change.CommitAsync(cancellationToken);
    }

    public async Task LeaveVisitAsync(Guid id, ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE PlaceCompanions SET HasLeft = 1 WHERE VisitId = {id.ToString()} AND UserId = {Id(userId)}", cancellationToken);
    }

    private async Task<IReadOnlyList<PlaceVisit>> ReadVisitsAsync(ulong guildId, string? only, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        var rows = await db.Database.SqlQuery<VisitRow>($"""
            SELECT v.Id, v.PlaceId, v.UserId, v.Day, v.Stars, v.Text FROM PlaceVisits v JOIN Places p ON p.Id = v.PlaceId
            WHERE p.GuildId = {guild} AND ({only} IS NULL OR v.Id = {only}) ORDER BY v.Day DESC, v.rowid DESC
            """).ToListAsync(cancellationToken);
        var with = (await db.Database.SqlQuery<CompanionRow>($"""
            SELECT c.VisitId, c.UserId FROM PlaceCompanions c JOIN PlaceVisits v ON v.Id = c.VisitId JOIN Places p ON p.Id = v.PlaceId
            WHERE p.GuildId = {guild} AND c.HasLeft = 0 AND ({only} IS NULL OR v.Id = {only}) ORDER BY c.rowid
            """).ToListAsync(cancellationToken)).ToLookup(row => row.VisitId, row => Number(row.UserId));
        return rows.Select(row => new PlaceVisit(Guid.Parse(row.Id), Guid.Parse(row.PlaceId), Number(row.UserId),
            DateOnly.ParseExact(row.Day, "yyyy-MM-dd", CultureInfo.InvariantCulture), (int)row.Stars, row.Text, with[row.Id].ToArray())).ToArray();
    }

    private static Place Read(ulong guildId, PlaceRow row) =>
        new(Guid.Parse(row.Id), guildId, Number(row.AddedBy), row.Name, Enum.TryParse<PlaceKind>(row.Kind, out var kind) ? kind : PlaceKind.Other,
            (int?)row.Price, row.Latitude, row.Longitude, row.Link);

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Number(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);
    private static string Day(DateOnly value) => value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private sealed record PlaceRow(string Id, string AddedBy, string Name, string Kind, long? Price, double Latitude, double Longitude, string? Link);
    private sealed record VisitRow(string Id, string PlaceId, string UserId, string Day, long Stars, string? Text);
    private sealed record CompanionRow(string VisitId, string UserId);
}
