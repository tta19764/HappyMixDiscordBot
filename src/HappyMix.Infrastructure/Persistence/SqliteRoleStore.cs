using System.Globalization;
using HappyMix.Application.Abstractions.Roles;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>RoleDisplay, RoleSets, RoleLooks, RoleCopies, PersonalRoles, DismissedRoleAdvice and RolePresets (rights as Discord's number).</summary>
internal sealed class SqliteRoleStore(IDbContextFactory<HappyMixDbContext> factory) : IRoleStore
{
    public async Task<RoleNotes> GetAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        var shown = await db.Database.SqlQuery<ShownRow>($"SELECT RoleId, Shown FROM RoleDisplay WHERE GuildId = {guild}").ToListAsync(cancellationToken);
        var personal = await db.Database.SqlQuery<PersonalRow>($"SELECT UserId, RoleId FROM PersonalRoles WHERE GuildId = {guild}").ToListAsync(cancellationToken);
        var dismissed = await db.Database.SqlQuery<string>($"SELECT Advice AS Value FROM DismissedRoleAdvice WHERE GuildId = {guild}").ToListAsync(cancellationToken);
        var presets = await db.Database.SqlQuery<PresetRow>($"SELECT Id, Name, Rights FROM RolePresets WHERE GuildId = {guild} ORDER BY Name").ToListAsync(cancellationToken);
        var sets = await db.Database.SqlQuery<ValueRow>($"SELECT RoleId, Value FROM RoleSets WHERE GuildId = {guild}").ToListAsync(cancellationToken);
        var looks = await db.Database.SqlQuery<ValueRow>($"SELECT RoleId, Value FROM RoleLooks WHERE GuildId = {guild}").ToListAsync(cancellationToken);
        var copies = await db.Database.SqlQuery<ValueRow>($"SELECT RoleId, Value FROM RoleCopies WHERE GuildId = {guild}").ToListAsync(cancellationToken);
        return new RoleNotes(shown.ToDictionary(row => Number(row.RoleId), row => row.Shown != 0), personal.ToDictionary(row => Number(row.UserId), row => Number(row.RoleId)),
            dismissed.ToHashSet(StringComparer.Ordinal), presets.Select(row => new SavedPreset(Guid.Parse(row.Id), row.Name, Number(row.Rights))).ToArray())
        {
            Sets = sets.ToDictionary(row => Number(row.RoleId), row => row.Value), Looks = looks.ToDictionary(row => Number(row.RoleId), row => row.Value),
            Copies = copies.ToDictionary(row => Number(row.RoleId), row => Number(row.Value))
        };
    }

    public Task SetShownAsync(ulong guildId, ulong roleId, bool? shown, CancellationToken cancellationToken = default) => RunAsync(shown is { } value
        ? (FormattableString)$"INSERT INTO RoleDisplay (GuildId, RoleId, Shown) VALUES ({Id(guildId)}, {Id(roleId)}, {(value ? 1 : 0)}) ON CONFLICT (GuildId, RoleId) DO UPDATE SET Shown = excluded.Shown"
        : $"DELETE FROM RoleDisplay WHERE GuildId = {Id(guildId)} AND RoleId = {Id(roleId)}", cancellationToken);

    public Task SetFollowedAsync(ulong guildId, ulong roleId, string? key, CancellationToken cancellationToken = default) => RunAsync(key is not null
        ? (FormattableString)$"INSERT INTO RoleSets (GuildId, RoleId, Value) VALUES ({Id(guildId)}, {Id(roleId)}, {key}) ON CONFLICT (GuildId, RoleId) DO UPDATE SET Value = excluded.Value"
        : $"DELETE FROM RoleSets WHERE GuildId = {Id(guildId)} AND RoleId = {Id(roleId)}", cancellationToken);

    public Task SetLookAsync(ulong guildId, ulong roleId, string? look, CancellationToken cancellationToken = default) => RunAsync(look is not null
        ? (FormattableString)$"INSERT INTO RoleLooks (GuildId, RoleId, Value) VALUES ({Id(guildId)}, {Id(roleId)}, {look}) ON CONFLICT (GuildId, RoleId) DO UPDATE SET Value = excluded.Value"
        : $"DELETE FROM RoleLooks WHERE GuildId = {Id(guildId)} AND RoleId = {Id(roleId)}", cancellationToken);

    public Task SetCopyAsync(ulong guildId, ulong roleId, ulong original, CancellationToken cancellationToken = default) => RunAsync(
        $"INSERT INTO RoleCopies (GuildId, RoleId, Value) VALUES ({Id(guildId)}, {Id(roleId)}, {Id(original)}) ON CONFLICT (GuildId, RoleId) DO UPDATE SET Value = excluded.Value", cancellationToken);

    public Task SetPersonalAsync(ulong guildId, ulong userId, ulong? roleId, CancellationToken cancellationToken = default) => RunAsync(roleId is { } role
        ? (FormattableString)$"INSERT INTO PersonalRoles (GuildId, UserId, RoleId) VALUES ({Id(guildId)}, {Id(userId)}, {Id(role)}) ON CONFLICT (GuildId, UserId) DO UPDATE SET RoleId = excluded.RoleId"
        : $"DELETE FROM PersonalRoles WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)}", cancellationToken);

    public async Task ForgetAsync(ulong guildId, ulong roleId, CancellationToken cancellationToken = default)
    {
        await RunAsync($"DELETE FROM RoleDisplay WHERE GuildId = {Id(guildId)} AND RoleId = {Id(roleId)}", cancellationToken);
        await RunAsync($"DELETE FROM RoleSets WHERE GuildId = {Id(guildId)} AND RoleId = {Id(roleId)}", cancellationToken);
        await RunAsync($"DELETE FROM RoleLooks WHERE GuildId = {Id(guildId)} AND RoleId = {Id(roleId)}", cancellationToken);
        await RunAsync($"DELETE FROM RoleCopies WHERE GuildId = {Id(guildId)} AND RoleId = {Id(roleId)}", cancellationToken);
        await RunAsync($"DELETE FROM PersonalRoles WHERE GuildId = {Id(guildId)} AND RoleId = {Id(roleId)}", cancellationToken);
    }

    public Task SetDismissedAsync(ulong guildId, string advice, bool dismissed, CancellationToken cancellationToken = default) => RunAsync(dismissed
        ? (FormattableString)$"INSERT OR IGNORE INTO DismissedRoleAdvice (GuildId, Advice) VALUES ({Id(guildId)}, {advice})"
        : $"DELETE FROM DismissedRoleAdvice WHERE GuildId = {Id(guildId)} AND Advice = {advice}", cancellationToken);

    public Task SavePresetAsync(ulong guildId, SavedPreset preset, CancellationToken cancellationToken = default) => RunAsync(
        $"INSERT INTO RolePresets (Id, GuildId, Name, Rights) VALUES ({preset.Id.ToString()}, {Id(guildId)}, {preset.Name}, {Id(preset.Rights)}) ON CONFLICT (Id) DO UPDATE SET Name = excluded.Name, Rights = excluded.Rights",
        cancellationToken);

    public Task RemovePresetAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default) =>
        RunAsync($"DELETE FROM RolePresets WHERE GuildId = {Id(guildId)} AND Id = {id.ToString()}", cancellationToken);

    private async Task RunAsync(FormattableString sql, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(sql, cancellationToken);
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Number(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);

    private sealed record ShownRow(string RoleId, long Shown);
    private sealed record ValueRow(string RoleId, string Value);
    private sealed record PersonalRow(string UserId, string RoleId);
    private sealed record PresetRow(string Id, string Name, string Rights);
}
