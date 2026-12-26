using HappyMix.Application.Abstractions.Barotrauma;
using HappyMix.Application.Abstractions.Roles;
using HappyMix.Application.Roles;

namespace HappyMix.Application.Barotrauma;

public static class CrewRules
{
    /// <summary>The game's lobby asks for three jobs as well, the favorite first.</summary>
    public const int MostJobs = 3;

    public static readonly IReadOnlyList<CrewJob> Jobs = Enum.GetValues<CrewJob>();

    /// <summary>The job's color in the game; the assistant has none there.</summary>
    public static string Color(CrewJob job) => job switch
    {
        CrewJob.Captain => "#a6bad6", CrewJob.Engineer => "#e0b86e", CrewJob.Mechanic => "#80dbe6", CrewJob.SecurityOfficer => "#a88b7a", CrewJob.MedicalDoctor => "#cf4f30", _ => "#8fae8b"
    };

    /// <summary>How the job is written in roles, looks and texts: securityOfficer.</summary>
    public static string Key(CrewJob job) => char.ToLowerInvariant(job.ToString()[0]) + job.ToString()[1..];

    /// <summary>Members take these roles themselves, so they must not give any power over the server.</summary>
    public static bool IsSafe(RoleBook book, GuildRole role) => (book.Extra(role) & ServerRights.Strong) == 0;

    /// <summary>A role an administrator may choose for a job: it says something about a person and nothing else needs it.</summary>
    public static bool CanStand(RoleBook book, GuildRole role, ulong adminId) =>
        book.Block(role, adminId) is null && role.Id != book.Census.GuildId && book.Uses[role.Id].All(use => use.Kind == RoleUseKind.Job)
        && book.Kind(role) is RoleKind.Job or RoleKind.Display or RoleKind.Access or RoleKind.Common && IsSafe(book, role);

    /// <summary>What to give and take so that someone has the role of their first job and of no other.</summary>
    public static RoleChange? Change(RoleBook book, IReadOnlyList<CrewRole> roles, RoleHolder member, CrewJob? first)
    {
        ulong? wanted = roles.FirstOrDefault(role => role.Job == first)?.RoleId;
        var mine = roles.Select(role => role.RoleId).Where(member.Roles.Contains).ToHashSet();
        ulong[] add = wanted is { } id && !mine.Contains(id) && Usable(book, id) ? [id] : [];
        ulong[] remove = mine.Where(role => role != wanted && Usable(book, role)).ToArray();
        return add.Length + remove.Length == 0 ? null : new RoleChange(member.Id, add, remove);
    }

    /// <summary>HappyMix can give the role, and nobody has turned it into something with power since it was chosen.</summary>
    public static bool Usable(RoleBook book, ulong roleId) => book.Role(roleId) is { } role && book.Block(role, book.Census.OwnerId) is null && IsSafe(book, role);
}
