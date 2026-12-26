namespace HappyMix.Application.Abstractions.Barotrauma;

/// <summary>The jobs a player of Barotrauma can have, in the game's own order.</summary>
public enum CrewJob { Captain, Engineer, Mechanic, SecurityOfficer, MedicalDoctor, Assistant }

/// <param name="Jobs">The one they play first, then those they can stand in for.</param>
public sealed record CrewMember(ulong UserId, IReadOnlyList<CrewJob> Jobs);

/// <param name="Made">HappyMix made the role, so it may also delete it.</param>
public sealed record CrewRole(CrewJob Job, ulong RoleId, bool Made);

public interface ICrewStore
{
    Task<IReadOnlyList<CrewMember>> MembersAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <param name="jobs">Nothing takes them off the crew.</param>
    Task SetJobsAsync(ulong guildId, ulong userId, IReadOnlyList<CrewJob> jobs, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<CrewRole>> RolesAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <param name="roleId">Null when the job has no role any more.</param>
    Task SetRoleAsync(ulong guildId, CrewJob job, ulong? roleId, bool made, CancellationToken cancellationToken = default);
}
