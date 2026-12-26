using System.Globalization;
using System.Text.Json;
using HappyMix.Application.Abstractions.Barotrauma;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Shared lists of Barotrauma mods, and the last thing Steam said about each mod (WorkshopMods).</summary>
internal sealed class SqliteModStore(IDbContextFactory<HappyMixDbContext> factory) : IModStore
{
    public async Task<IReadOnlyList<ListedMod>> ListAsync(ModListKey list, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<ItemRow>($"SELECT ModId, AddedBy, AddedAt FROM ModListItems WHERE GuildId = {Id(list.GuildId)} AND GroupId = {Id(list.GroupId)} ORDER BY Place, rowid").ToListAsync(cancellationToken))
            .Select(row => new ListedMod(row.ModId, Number(row.AddedBy), Time(row.AddedAt))).ToArray();
    }

    public async Task<IReadOnlyDictionary<ModListKey, int>> CountsAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<CountRow>($"SELECT GroupId, COUNT(*) AS Count FROM ModListItems WHERE GuildId = {Id(guildId)} GROUP BY GroupId").ToListAsync(cancellationToken))
            .ToDictionary(row => new ModListKey(guildId, row.GroupId.Length == 0 ? null : Guid.Parse(row.GroupId)), row => row.Count);
    }

    public async Task AddAsync(ModListKey list, IReadOnlyList<ListedMod> mods, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var change = await db.Database.BeginTransactionAsync(cancellationToken);
        foreach (var mod in mods)
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO ModListItems (GuildId, GroupId, ModId, AddedBy, AddedAt, Place)
                SELECT {Id(list.GuildId)}, {Id(list.GroupId)}, {mod.ModId}, {Id(mod.AddedBy)}, {mod.AddedAt.ToUnixTimeSeconds()},
                    (SELECT COALESCE(MAX(Place), -1) + 1 FROM ModListItems WHERE GuildId = {Id(list.GuildId)} AND GroupId = {Id(list.GroupId)})
                WHERE true ON CONFLICT (GuildId, GroupId, ModId) DO NOTHING
                """, cancellationToken);
        await change.CommitAsync(cancellationToken);
    }

    public async Task RemoveAsync(ModListKey list, string modId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM ModListItems WHERE GuildId = {Id(list.GuildId)} AND GroupId = {Id(list.GroupId)} AND ModId = {modId};
            DELETE FROM ModVotes WHERE GuildId = {Id(list.GuildId)} AND GroupId = {Id(list.GroupId)} AND ModId = {modId};
            DELETE FROM ModNotes WHERE GuildId = {Id(list.GuildId)} AND GroupId = {Id(list.GroupId)} AND ModId = {modId};
            """, cancellationToken);
    }

    public async Task OrderAsync(ModListKey list, IReadOnlyList<string> modIds, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var change = await db.Database.BeginTransactionAsync(cancellationToken);
        for (int place = 0; place < modIds.Count; place++)
            await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE ModListItems SET Place = {place} WHERE GuildId = {Id(list.GuildId)} AND GroupId = {Id(list.GroupId)} AND ModId = {modIds[place]}", cancellationToken);
        await change.CommitAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<ModOpinion>> OpinionsAsync(ModListKey list, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<VoteRow>($"SELECT ModId, UserId, IsFor FROM ModVotes WHERE GuildId = {Id(list.GuildId)} AND GroupId = {Id(list.GroupId)} ORDER BY rowid").ToListAsync(cancellationToken))
            .Select(row => new ModOpinion(row.ModId, Number(row.UserId), row.IsFor)).ToArray();
    }

    public async Task VoteAsync(ModListKey list, string modId, ulong userId, bool? likes, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        if (likes is not { } vote)
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM ModVotes WHERE GuildId = {Id(list.GuildId)} AND GroupId = {Id(list.GroupId)} AND ModId = {modId} AND UserId = {Id(userId)}", cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO ModVotes (GuildId, GroupId, ModId, UserId, IsFor) VALUES ({Id(list.GuildId)}, {Id(list.GroupId)}, {modId}, {Id(userId)}, {vote})
                ON CONFLICT (GuildId, GroupId, ModId, UserId) DO UPDATE SET IsFor = excluded.IsFor
                """, cancellationToken);
    }

    public async Task<IReadOnlyList<ModOwner>> OwnersAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<OwnerRow>($"SELECT ModId, UserId FROM ModOwners WHERE GuildId = {Id(guildId)} ORDER BY rowid").ToListAsync(cancellationToken))
            .Select(row => new ModOwner(row.ModId, Number(row.UserId))).ToArray();
    }

    public async Task SetOwnedAsync(ulong guildId, ulong userId, IReadOnlyCollection<string> have, IReadOnlyCollection<string> haveNot, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var change = await db.Database.BeginTransactionAsync(cancellationToken);
        foreach (string mod in haveNot)
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM ModOwners WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)} AND ModId = {mod}", cancellationToken);
        foreach (string mod in have)
            await db.Database.ExecuteSqlInterpolatedAsync($"INSERT OR IGNORE INTO ModOwners (GuildId, UserId, ModId) VALUES ({Id(guildId)}, {Id(userId)}, {mod})", cancellationToken);
        await change.CommitAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<ModNote>> NotesAsync(ModListKey list, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<NoteRow>($"SELECT Id, ModId, UserId, Text, At FROM ModNotes WHERE GuildId = {Id(list.GuildId)} AND GroupId = {Id(list.GroupId)} ORDER BY At, rowid").ToListAsync(cancellationToken))
            .Select(row => new ModNote(Guid.Parse(row.Id), row.ModId, Number(row.UserId), row.Text, Time(row.At))).ToArray();
    }

    public async Task AddNoteAsync(ModListKey list, ModNote note, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO ModNotes (Id, GuildId, GroupId, ModId, UserId, Text, At)
            VALUES ({note.Id.ToString("D")}, {Id(list.GuildId)}, {Id(list.GroupId)}, {note.ModId}, {Id(note.UserId)}, {note.Text}, {note.At.ToUnixTimeSeconds()})
            """, cancellationToken);
    }

    public async Task RemoveNoteAsync(ModListKey list, Guid noteId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM ModNotes WHERE Id = {noteId.ToString("D")} AND GuildId = {Id(list.GuildId)} AND GroupId = {Id(list.GroupId)}", cancellationToken);
    }

    public async Task<WorkshopPack?> CollectionAsync(ModListKey list, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<CollectionRow>($"SELECT CollectionId, Mods, CheckedAt FROM ModCollections WHERE GuildId = {Id(list.GuildId)} AND GroupId = {Id(list.GroupId)}").ToListAsync(cancellationToken))
            .Select(row => new WorkshopPack(row.CollectionId, row.Mods.Split(',', StringSplitOptions.RemoveEmptyEntries), Time(row.CheckedAt))).FirstOrDefault();
    }

    public async Task SetCollectionAsync(ModListKey list, WorkshopPack? collection, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        if (collection is null)
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM ModCollections WHERE GuildId = {Id(list.GuildId)} AND GroupId = {Id(list.GroupId)}", cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO ModCollections (GuildId, GroupId, CollectionId, Mods, CheckedAt)
                VALUES ({Id(list.GuildId)}, {Id(list.GroupId)}, {collection.Id}, {string.Join(',', collection.Mods)}, {collection.CheckedAt.ToUnixTimeSeconds()})
                ON CONFLICT (GuildId, GroupId) DO UPDATE SET CollectionId = excluded.CollectionId, Mods = excluded.Mods, CheckedAt = excluded.CheckedAt
                """, cancellationToken);
    }

    public async Task<IReadOnlyDictionary<string, (WorkshopMod Mod, DateTimeOffset At)>> KnownAsync(IReadOnlyCollection<string> modIds, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string ids = JsonSerializer.Serialize(modIds);
        return (await db.Database.SqlQuery<KnownRow>($"SELECT Id, Data, CheckedAt FROM WorkshopMods WHERE Id IN (SELECT value FROM json_each({ids}))").ToListAsync(cancellationToken))
            .ToDictionary(row => row.Id, row => (JsonSerializer.Deserialize<WorkshopMod>(row.Data)!, Time(row.CheckedAt)), StringComparer.Ordinal);
    }

    public async Task LearnAsync(IReadOnlyList<WorkshopMod> mods, DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var change = await db.Database.BeginTransactionAsync(cancellationToken);
        foreach (var mod in mods)
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO WorkshopMods (Id, Data, CheckedAt) VALUES ({mod.Id}, {JsonSerializer.Serialize(mod)}, {at.ToUnixTimeSeconds()})
                ON CONFLICT (Id) DO UPDATE SET Data = excluded.Data, CheckedAt = excluded.CheckedAt
                """, cancellationToken);
        await change.CommitAsync(cancellationToken);
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static string Id(Guid? value) => value?.ToString("D") ?? "";
    private static ulong Number(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);
    private static DateTimeOffset Time(long seconds) => DateTimeOffset.FromUnixTimeSeconds(seconds);

    private sealed record ItemRow(string ModId, string AddedBy, long AddedAt);
    private sealed record CountRow(string GroupId, int Count);
    private sealed record VoteRow(string ModId, string UserId, bool IsFor);
    private sealed record OwnerRow(string ModId, string UserId);
    private sealed record NoteRow(string Id, string ModId, string UserId, string Text, long At);
    private sealed record CollectionRow(string CollectionId, string Mods, long CheckedAt);
    private sealed record KnownRow(string Id, string Data, long CheckedAt);
}
