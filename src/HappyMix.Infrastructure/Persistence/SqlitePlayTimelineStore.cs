using System.Globalization;
using System.Text.Json;
using HappyMix.Application.Abstractions.Live;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>PlaySettings and PlayingNow.</summary>
internal sealed class SqlitePlayTimelineStore(IDbContextFactory<HappyMixDbContext> factory) : IPlayTimelineStore
{
    public async Task<PlaySettings> GetSettingsAsync(ulong userId)
    {
        await using var db = await factory.CreateDbContextAsync();
        string user = Id(userId);
        var row = (await db.Database.SqlQuery<SettingsRow>(
            $"SELECT UserId, Share, UseSteam, UseDiscord, Hidden FROM PlaySettings WHERE UserId = {user}").ToListAsync()).FirstOrDefault();
        return row is null ? new PlaySettings(userId)
            : new PlaySettings(userId, row.Share != 0, row.UseSteam != 0, row.UseDiscord != 0, JsonSerializer.Deserialize<string[]>(row.Hidden) ?? []);
    }

    public async Task<IReadOnlySet<ulong>> ListNotSharingAsync()
    {
        await using var db = await factory.CreateDbContextAsync();
        return (await db.Database.SqlQuery<string>($"SELECT UserId AS Value FROM PlaySettings WHERE Share = 0").ToListAsync())
            .Select(id => ulong.Parse(id, CultureInfo.InvariantCulture)).ToHashSet();
    }

    public async Task SaveSettingsAsync(PlaySettings settings)
    {
        await using var db = await factory.CreateDbContextAsync();
        string hidden = JsonSerializer.Serialize(settings.HiddenGames);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO PlaySettings (UserId, Share, UseSteam, UseDiscord, Hidden)
            VALUES ({Id(settings.UserId)}, {(settings.Share ? 1 : 0)}, {(settings.UseSteam ? 1 : 0)}, {(settings.UseDiscord ? 1 : 0)}, {hidden})
            ON CONFLICT (UserId) DO UPDATE SET Share = excluded.Share, UseSteam = excluded.UseSteam, UseDiscord = excluded.UseDiscord, Hidden = excluded.Hidden
            """);
    }

    public async Task<PlayingNow?> GetNowAsync(ulong userId) => await ListNowAsync([userId]) is { Count: > 0 } found ? found[0] : null;

    public async Task<IReadOnlyList<PlayingNow>> ListNowAsync(IReadOnlyCollection<ulong>? userIds = null)
    {
        await using var db = await factory.CreateDbContextAsync();
        var rows = await db.Database.SqlQuery<NowRow>($"SELECT UserId, Game, Sources, StartedUtc, SeenUtc FROM PlayingNow").ToListAsync();
        var wanted = userIds?.Select(Id).ToHashSet(StringComparer.Ordinal);
        return rows.Where(row => wanted is null || wanted.Contains(row.UserId))
            .Select(row => new PlayingNow(ulong.Parse(row.UserId, CultureInfo.InvariantCulture), row.Game, (PlaySources)row.Sources,
                DateTimeOffset.FromUnixTimeSeconds(row.StartedUtc), DateTimeOffset.FromUnixTimeSeconds(row.SeenUtc))).ToArray();
    }

    public async Task SaveNowAsync(PlayingNow playing)
    {
        await using var db = await factory.CreateDbContextAsync();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO PlayingNow (UserId, Game, Sources, StartedUtc, SeenUtc)
            VALUES ({Id(playing.UserId)}, {playing.Game}, {(int)playing.Sources}, {playing.Started.ToUnixTimeSeconds()}, {playing.Seen.ToUnixTimeSeconds()})
            ON CONFLICT (UserId) DO UPDATE SET Game = excluded.Game, Sources = excluded.Sources, StartedUtc = excluded.StartedUtc, SeenUtc = excluded.SeenUtc
            """);
    }

    public async Task RemoveNowAsync(ulong userId)
    {
        await using var db = await factory.CreateDbContextAsync();
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM PlayingNow WHERE UserId = {Id(userId)}");
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);

    private sealed record SettingsRow(string UserId, long Share, long UseSteam, long UseDiscord, string Hidden);
    private sealed record NowRow(string UserId, string Game, long Sources, long StartedUtc, long SeenUtc);
}
