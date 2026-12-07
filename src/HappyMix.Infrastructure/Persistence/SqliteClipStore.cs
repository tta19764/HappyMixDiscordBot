using System.Globalization;
using HappyMix.Application.Abstractions.Clips;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Outplayed clips posted in each server (OutplayedClips).</summary>
internal sealed class SqliteClipStore(IDbContextFactory<HappyMixDbContext> factory) : IClipStore
{
    public async Task<bool> AddAsync(OutplayedClip clip, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR IGNORE INTO OutplayedClips (GuildId, ClipId, Game, GameName, Url, ChannelId, MessageId, AuthorId, PostedUtc, VideoUrl, ImageUrl)
            VALUES ({Id(clip.GuildId)}, {clip.ClipId}, {clip.Game}, {clip.GameName}, {clip.Url}, {Id(clip.ChannelId)}, {Id(clip.MessageId)},
                {Id(clip.AuthorId)}, {clip.PostedAt.ToUnixTimeSeconds()}, {clip.VideoUrl}, {clip.ImageUrl})
            """, cancellationToken) > 0;
    }

    public async Task<bool> ExistsAsync(ulong guildId, string clipId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        return (await db.Database.SqlQuery<long>($"SELECT COUNT(*) AS Value FROM OutplayedClips WHERE GuildId = {guild} AND ClipId = {clipId}")
            .ToListAsync(cancellationToken)).FirstOrDefault() > 0;
    }

    public async Task<IReadOnlyList<ClipGame>> GamesAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        // The newest clip's spelling of the game's name wins.
        return (await db.Database.SqlQuery<GameRow>($"""
                SELECT Game, (SELECT c.GameName FROM OutplayedClips c WHERE c.GuildId = o.GuildId AND c.Game = o.Game ORDER BY c.PostedUtc DESC LIMIT 1) AS Name,
                    COUNT(*) AS Count
                FROM OutplayedClips o WHERE GuildId = {guild} GROUP BY Game
                """).ToListAsync(cancellationToken))
            .Select(row => new ClipGame(row.Game, row.Name, (int)row.Count))
            .OrderByDescending(game => game.Count).ThenBy(game => game.Name, StringComparer.CurrentCultureIgnoreCase)
            .ToArray();
    }

    public async Task<(IReadOnlyList<OutplayedClip> Clips, int Total)> ListAsync(ulong guildId, string? game, int skip, int take,
        CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        var rows = game is null
            ? await db.Database.SqlQuery<ClipRow>($"SELECT * FROM OutplayedClips WHERE GuildId = {guild} ORDER BY PostedUtc DESC LIMIT {take} OFFSET {skip}")
                .ToListAsync(cancellationToken)
            : await db.Database.SqlQuery<ClipRow>($"SELECT * FROM OutplayedClips WHERE GuildId = {guild} AND Game = {game} ORDER BY PostedUtc DESC LIMIT {take} OFFSET {skip}")
                .ToListAsync(cancellationToken);
        var total = game is null
            ? await db.Database.SqlQuery<long>($"SELECT COUNT(*) AS Value FROM OutplayedClips WHERE GuildId = {guild}").ToListAsync(cancellationToken)
            : await db.Database.SqlQuery<long>($"SELECT COUNT(*) AS Value FROM OutplayedClips WHERE GuildId = {guild} AND Game = {game}").ToListAsync(cancellationToken);
        return (rows.Select(row => new OutplayedClip(Parse(row.GuildId), row.ClipId, row.Game, row.GameName, row.Url, Parse(row.ChannelId), Parse(row.MessageId),
            Parse(row.AuthorId), DateTimeOffset.FromUnixTimeSeconds(row.PostedUtc), row.VideoUrl, row.ImageUrl)).ToArray(), (int)total.FirstOrDefault());
    }

    public async Task<int> RemoveMessageAsync(ulong guildId, ulong messageId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync(
            $"DELETE FROM OutplayedClips WHERE GuildId = {Id(guildId)} AND MessageId = {Id(messageId)}", cancellationToken);
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Parse(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);

    private sealed record GameRow(string Game, string Name, long Count);
    private sealed record ClipRow(string GuildId, string ClipId, string Game, string GameName, string Url, string ChannelId, string MessageId,
        string AuthorId, long PostedUtc, string? VideoUrl, string? ImageUrl);
}
