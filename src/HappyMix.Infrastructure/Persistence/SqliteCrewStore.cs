using System.Globalization;
using HappyMix.Application.Abstractions.Barotrauma;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Jobs of members (CrewMembers, in the order they like them, with commas between) and the jobs' roles (CrewRoles).</summary>
internal sealed class SqliteCrewStore(IDbContextFactory<HappyMixDbContext> factory) : ICrewStore
{
    public async Task<IReadOnlyList<CrewMember>> MembersAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<MemberRow>($"SELECT UserId, Jobs FROM CrewMembers WHERE GuildId = {Id(guildId)} ORDER BY rowid").ToListAsync(cancellationToken))
            .Select(row => new CrewMember(Number(row.UserId), row.Jobs.Split(',').Select(Enum.Parse<CrewJob>).ToArray())).ToArray();
    }

    public async Task SetJobsAsync(ulong guildId, ulong userId, IReadOnlyList<CrewJob> jobs, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        if (jobs.Count == 0)
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM CrewMembers WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)}", cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO CrewMembers (GuildId, UserId, Jobs) VALUES ({Id(guildId)}, {Id(userId)}, {string.Join(',', jobs)})
                ON CONFLICT (GuildId, UserId) DO UPDATE SET Jobs = excluded.Jobs
                """, cancellationToken);
    }

    public async Task<IReadOnlyList<CrewRole>> RolesAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<RoleRow>($"SELECT Job, RoleId, Made FROM CrewRoles WHERE GuildId = {Id(guildId)}").ToListAsync(cancellationToken))
            .Select(row => new CrewRole(Enum.Parse<CrewJob>(row.Job), Number(row.RoleId), row.Made)).OrderBy(role => role.Job).ToArray();
    }

    public async Task SetRoleAsync(ulong guildId, CrewJob job, ulong? roleId, bool made, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        if (roleId is not { } role)
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM CrewRoles WHERE GuildId = {Id(guildId)} AND Job = {job.ToString()}", cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO CrewRoles (GuildId, Job, RoleId, Made) VALUES ({Id(guildId)}, {job.ToString()}, {Id(role)}, {made})
                ON CONFLICT (GuildId, Job) DO UPDATE SET RoleId = excluded.RoleId, Made = excluded.Made
                """, cancellationToken);
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Number(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);

    private sealed record MemberRow(string UserId, string Jobs);
    private sealed record RoleRow(string Job, string RoleId, bool Made);
}
