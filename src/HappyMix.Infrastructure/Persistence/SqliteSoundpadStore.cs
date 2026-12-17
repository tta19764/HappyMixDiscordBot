using System.Globalization;
using HappyMix.Application.Abstractions.Soundpad;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>The soundpad's settings, sounds, bans and plays.</summary>
internal sealed class SqliteSoundpadStore(IDbContextFactory<HappyMixDbContext> factory) : ISoundpadStore
{
    private const string SoundColumns = "Id, GuildId, Name, Price, Volume, Enabled, DurationMs, CreatedBy, CreatedUtc, Plays, Emoji, (Picture IS NOT NULL) AS HasPicture";

    public async Task<SoundpadSettings> GetSettingsAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        var row = (await db.Database.SqlQuery<SettingsRow>($"SELECT * FROM SoundpadSettings WHERE GuildId = {guild}").ToListAsync(cancellationToken)).FirstOrDefault();
        return row is null ? new SoundpadSettings(guildId) : Settings(row);
    }

    public async Task SaveSettingsAsync(SoundpadSettings s, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO SoundpadSettings (GuildId, Enabled, WhoCanCall, CallPrice, StayInChannel, IdleMinutes, LeaveWhenAlone, CooldownSeconds,
                MaxPerMinute, MaxSeconds, QueueSize, MustBeInChannel, AdminsPlayFree, MoveBusyBot, Volume, LastChannelId)
            VALUES ({Id(s.GuildId)}, {B(s.Enabled)}, {s.WhoCanCall}, {s.CallPrice}, {B(s.StayInChannel)}, {s.IdleMinutes}, {B(s.LeaveWhenAlone)},
                {s.CooldownSeconds}, {s.MaxPerMinute}, {s.MaxSeconds}, {s.QueueSize}, {B(s.MustBeInChannel)}, {B(s.AdminsPlayFree)},
                {B(s.MoveBusyBot)}, {s.Volume}, {Id(s.LastChannelId)})
            ON CONFLICT (GuildId) DO UPDATE SET Enabled = excluded.Enabled, WhoCanCall = excluded.WhoCanCall, CallPrice = excluded.CallPrice,
                StayInChannel = excluded.StayInChannel, IdleMinutes = excluded.IdleMinutes, LeaveWhenAlone = excluded.LeaveWhenAlone,
                CooldownSeconds = excluded.CooldownSeconds, MaxPerMinute = excluded.MaxPerMinute, MaxSeconds = excluded.MaxSeconds,
                QueueSize = excluded.QueueSize, MustBeInChannel = excluded.MustBeInChannel, AdminsPlayFree = excluded.AdminsPlayFree,
                MoveBusyBot = excluded.MoveBusyBot, Volume = excluded.Volume, LastChannelId = excluded.LastChannelId
            """, cancellationToken);
    }

    public async Task<IReadOnlyList<SoundpadSettings>> ListStayingAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<SettingsRow>($"SELECT * FROM SoundpadSettings WHERE Enabled = 1 AND StayInChannel = 1 AND LastChannelId <> '0'")
            .ToListAsync(cancellationToken)).Select(Settings).ToArray();
    }

    public async Task SetLastChannelAsync(ulong guildId, ulong channelId, CancellationToken cancellationToken = default)
    {
        var settings = await GetSettingsAsync(guildId, cancellationToken);
        await SaveSettingsAsync(settings with { LastChannelId = channelId }, cancellationToken);
    }

    public async Task<IReadOnlyList<Sound>> SoundsAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        return (await db.Database.SqlQueryRaw<SoundRow>($"SELECT {SoundColumns} FROM Sounds WHERE GuildId = {{0}}", guild).ToListAsync(cancellationToken))
            .Select(Sound).OrderBy(sound => sound.Name, StringComparer.CurrentCultureIgnoreCase).ToArray();
    }

    public async Task<Sound?> SoundAsync(ulong guildId, Guid soundId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQueryRaw<SoundRow>($"SELECT {SoundColumns} FROM Sounds WHERE GuildId = {{0}} AND Id = {{1}}", Id(guildId), soundId.ToString())
            .ToListAsync(cancellationToken)).Select(Sound).FirstOrDefault();
    }

    public async Task<byte[]?> AudioAsync(ulong guildId, Guid soundId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), id = soundId.ToString();
        return (await db.Database.SqlQuery<AudioRow>($"SELECT Audio FROM Sounds WHERE GuildId = {guild} AND Id = {id}").ToListAsync(cancellationToken)).FirstOrDefault()?.Audio;
    }

    public async Task AddSoundAsync(Sound sound, byte[] audio, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO Sounds (Id, GuildId, Name, Price, Volume, Enabled, DurationMs, Audio, CreatedBy, CreatedUtc, Plays, Emoji)
            VALUES ({sound.Id.ToString()}, {Id(sound.GuildId)}, {sound.Name}, {sound.Price}, {sound.Volume}, {B(sound.Enabled)}, {sound.DurationMs},
                {audio}, {Id(sound.CreatedBy)}, {sound.CreatedAt.ToUnixTimeSeconds()}, {sound.Plays}, {sound.Emoji})
            """, cancellationToken);
    }

    public async Task UpdateSoundAsync(Sound sound, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE Sounds SET Name = {sound.Name}, Price = {sound.Price}, Volume = {sound.Volume}, Enabled = {B(sound.Enabled)}, Plays = {sound.Plays}, Emoji = {sound.Emoji}
            WHERE GuildId = {Id(sound.GuildId)} AND Id = {sound.Id.ToString()}
            """, cancellationToken);
    }

    public async Task ReplaceAudioAsync(ulong guildId, Guid soundId, byte[] audio, int durationMs, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE Sounds SET Audio = {audio}, DurationMs = {durationMs} WHERE GuildId = {Id(guildId)} AND Id = {soundId.ToString()}", cancellationToken);
    }

    public async Task<SoundPicture?> PictureAsync(ulong guildId, Guid soundId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), id = soundId.ToString();
        var row = (await db.Database.SqlQuery<PictureRow>($"SELECT Picture, PictureType FROM Sounds WHERE GuildId = {guild} AND Id = {id} AND Picture IS NOT NULL")
            .ToListAsync(cancellationToken)).FirstOrDefault();
        return row is null ? null : new SoundPicture(row.Picture, row.PictureType ?? "image/png");
    }

    public async Task SetPictureAsync(ulong guildId, Guid soundId, SoundPicture? picture, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE Sounds SET Picture = {picture?.Data}, PictureType = {picture?.ContentType} WHERE GuildId = {Id(guildId)} AND Id = {soundId.ToString()}", cancellationToken);
    }

    public async Task DeleteSoundAsync(ulong guildId, Guid soundId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM Sounds WHERE GuildId = {Id(guildId)} AND Id = {soundId.ToString()}", cancellationToken);
    }

    public async Task<IReadOnlyList<SoundpadBan>> BansAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        return (await db.Database.SqlQuery<BanRow>($"SELECT UserId, ByUserId, AtUtc, Reason FROM SoundpadBans WHERE GuildId = {guild} ORDER BY AtUtc DESC")
            .ToListAsync(cancellationToken)).Select(row => new SoundpadBan(Parse(row.UserId), Parse(row.ByUserId), DateTimeOffset.FromUnixTimeSeconds(row.AtUtc), row.Reason)).ToArray();
    }

    public async Task BanAsync(ulong guildId, SoundpadBan ban, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO SoundpadBans (GuildId, UserId, ByUserId, AtUtc, Reason) VALUES ({Id(guildId)}, {Id(ban.UserId)}, {Id(ban.By)}, {ban.At.ToUnixTimeSeconds()}, {ban.Reason})
            ON CONFLICT (GuildId, UserId) DO UPDATE SET ByUserId = excluded.ByUserId, AtUtc = excluded.AtUtc, Reason = excluded.Reason
            """, cancellationToken);
    }

    public async Task UnbanAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM SoundpadBans WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)}", cancellationToken);
    }

    public async Task<long> AddPlayAsync(ulong guildId, SoundPlay play, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<long>($"""
            INSERT INTO SoundPlays (GuildId, UserId, SoundId, Name, Price, AtMs, Played)
            VALUES ({Id(guildId)}, {Id(play.UserId)}, {play.SoundId?.ToString()}, {play.Name}, {play.Price}, {play.At.ToUnixTimeMilliseconds()}, {B(play.Played)})
            RETURNING Id AS Value
            """).ToListAsync(cancellationToken)).Single();
    }

    public async Task MarkNotPlayedAsync(long playId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE SoundPlays SET Played = 0 WHERE Id = {playId}", cancellationToken);
    }

    public async Task<IReadOnlyList<SoundPlay>> PlaysAsync(ulong guildId, ulong? userId, DateTimeOffset since, int limit, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        string? user = userId is { } id ? Id(id) : null;
        long from = since.ToUnixTimeMilliseconds();
        return (await db.Database.SqlQuery<PlayRow>($"""
                SELECT UserId, SoundId, Name, Price, AtMs, Played FROM SoundPlays
                WHERE GuildId = {guild} AND AtMs >= {from} AND ({user} IS NULL OR UserId = {user})
                ORDER BY AtMs DESC, Id DESC LIMIT {limit}
                """).ToListAsync(cancellationToken))
            .Select(row => new SoundPlay(Parse(row.UserId), row.SoundId is null ? null : Guid.Parse(row.SoundId), row.Name, (int)row.Price,
                DateTimeOffset.FromUnixTimeMilliseconds(row.AtMs), row.Played != 0)).ToArray();
    }

    private static SoundpadSettings Settings(SettingsRow r) => new(Parse(r.GuildId), r.Enabled != 0, SoundpadCallers.Normalize(r.WhoCanCall), (int)r.CallPrice,
        r.StayInChannel != 0, (int)r.IdleMinutes, r.LeaveWhenAlone != 0, (int)r.CooldownSeconds, (int)r.MaxPerMinute, (int)r.MaxSeconds, (int)r.QueueSize,
        r.MustBeInChannel != 0, r.AdminsPlayFree != 0, r.MoveBusyBot != 0, (int)r.Volume, Parse(r.LastChannelId));

    private static Sound Sound(SoundRow r) => new(Guid.Parse(r.Id), Parse(r.GuildId), r.Name, (int)r.Price, (int)r.Volume, r.Enabled != 0, (int)r.DurationMs,
        Parse(r.CreatedBy), DateTimeOffset.FromUnixTimeSeconds(r.CreatedUtc), (int)r.Plays, r.Emoji, r.HasPicture != 0);

    private static long B(bool value) => value ? 1 : 0;
    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Parse(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);

    private sealed record SettingsRow(string GuildId, long Enabled, string WhoCanCall, long CallPrice, long StayInChannel, long IdleMinutes, long LeaveWhenAlone,
        long CooldownSeconds, long MaxPerMinute, long MaxSeconds, long QueueSize, long MustBeInChannel, long AdminsPlayFree, long MoveBusyBot, long Volume,
        string LastChannelId);
    private sealed record SoundRow(string Id, string GuildId, string Name, long Price, long Volume, long Enabled, long DurationMs, string CreatedBy, long CreatedUtc, long Plays,
        string? Emoji, long HasPicture);
    private sealed record PictureRow(byte[] Picture, string? PictureType);
    private sealed record AudioRow(byte[] Audio);
    private sealed record BanRow(string UserId, string ByUserId, long AtUtc, string? Reason);
    private sealed record PlayRow(string UserId, string? SoundId, string Name, long Price, long AtMs, long Played);
}
