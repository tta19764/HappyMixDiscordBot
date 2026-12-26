using HappyMix.Application.Abstractions.Barotrauma;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Roles;
using HappyMix.Application.Roles;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Barotrauma;

/// <param name="RoleId">The job's role in Discord; null without one.</param>
/// <param name="Color">The role's color, or the job's in the game.</param>
public sealed record CrewJobRow(CrewJob Job, string Color, ulong? RoleId, string? RoleName);

/// <param name="Mine">The reader's own jobs, the favorite first.</param>
public sealed record CrewPage(IReadOnlyList<CrewJobRow> Jobs, IReadOnlyList<CrewMember> People, IReadOnlyList<CrewJob> Mine, int MostJobs);

/// <summary>What became of the role in Discord after someone chose their jobs.</summary>
public enum CrewRoleResult { NoRole, Given, Failed }

/// <summary>A role that can stand for a job.</summary>
/// <param name="Channels">In how many channels it has rules of its own: whoever picks the job gets into those too.</param>
public sealed record CrewRoleChoice(ulong Id, string Name, string? Color, int Channels, int People);

/// <param name="Made">HappyMix made the current role.</param>
/// <param name="Color">What a new role would have.</param>
public sealed record CrewRoleRow(CrewJob Job, ulong? RoleId, bool Made, string Color);

/// <param name="CanManage">HappyMix has the right to manage roles.</param>
public sealed record CrewRolesPage(bool CanManage, IReadOnlyList<CrewRoleRow> Jobs, IReadOnlyList<CrewRoleChoice> Choices);

/// <summary>The role of a job: an existing one, a new one with this name, or none when both are null.</summary>
public sealed record CrewRoleWish(CrewJob Job, ulong? RoleId, string? NewName);

public sealed record GetCrewQuery(ulong GuildId, ulong UserId) : IQuery<CrewPage>;

public sealed record SetMyJobsCommand(ulong GuildId, ulong UserId, IReadOnlyList<CrewJob> Jobs) : ICommand<CrewRoleResult>;

public sealed record GetCrewRolesQuery(ulong GuildId, ulong AdminId) : IQuery<CrewRolesPage>;

/// <param name="DeleteUnused">Deletes roles HappyMix made that no job has any more; others stay in Discord either way.</param>
public sealed record SaveCrewRolesCommand(ulong GuildId, ulong AdminId, IReadOnlyList<CrewRoleWish> Wishes, bool DeleteUnused) : ICommand;

internal sealed class CrewHandlers(ICrewStore store, RoleBooks books, IServerRoles discord) : IQueryHandler<GetCrewQuery, CrewPage>, ICommandHandler<SetMyJobsCommand, CrewRoleResult>,
    IQueryHandler<GetCrewRolesQuery, CrewRolesPage>, ICommandHandler<SaveCrewRolesCommand>
{
    private const int MaxName = 100;

    private static readonly ErrorDescriptor WrongJobs = new("Crew.Jobs", "Baro_WrongJobs"), WrongRole = new("Crew.Role", "Baro_WrongRole"), WrongName = new("Crew.Name", "Baro_WrongName"),
        Unavailable = new("Roles.Unavailable", "Roles_Unavailable"), NoRight = new("Roles.NoRight", "App_Role_Block_noRight"), Partly = new("Roles.Partly", "Roles_Partly"),
        Refused = new("Roles.Refused", "Roles_Refused");

    public async Task<Result<CrewPage>> Handle(GetCrewQuery query, CancellationToken cancellationToken)
    {
        var book = await books.OpenAsync(query.GuildId, false, cancellationToken);
        var roles = await store.RolesAsync(query.GuildId, cancellationToken);
        var people = await store.MembersAsync(query.GuildId, cancellationToken);
        // Whoever left the server left the crew; they are back in it when they return.
        if (book is { Census.Complete: true })
            people = people.Where(person => book.Member(person.UserId) is not null).ToArray();
        return new CrewPage(CrewRules.Jobs.Select(job =>
        {
            var role = roles.FirstOrDefault(role => role.Job == job) is { } set ? book?.Role(set.RoleId) : null;
            return new CrewJobRow(job, role?.Color ?? CrewRules.Color(job), role?.Id, role?.Name);
        }).ToArray(), people, people.FirstOrDefault(person => person.UserId == query.UserId)?.Jobs ?? [], CrewRules.MostJobs);
    }

    public async Task<Result<CrewRoleResult>> Handle(SetMyJobsCommand command, CancellationToken cancellationToken)
    {
        var jobs = command.Jobs.Distinct().ToArray();
        if (jobs.Length != command.Jobs.Count || jobs.Length > CrewRules.MostJobs || !jobs.All(Enum.IsDefined))
            return Result.Failure<CrewRoleResult>(WrongJobs);
        await store.SetJobsAsync(command.GuildId, command.UserId, jobs, cancellationToken);
        var roles = await store.RolesAsync(command.GuildId, cancellationToken);
        if (roles.Count == 0)
            return CrewRoleResult.NoRole;
        CrewJob? first = jobs.Length > 0 ? jobs[0] : null;
        var wanted = roles.FirstOrDefault(role => role.Job == first);
        if (await books.OpenAsync(command.GuildId, true, cancellationToken) is not { } book || book.Member(command.UserId) is not { } member)
            return CrewRoleResult.Failed;
        try
        {
            if (CrewRules.Change(book, roles, member, first) is { } change && (await discord.ChangeMembersAsync(command.GuildId, command.UserId, [change], cancellationToken)).Count > 0)
                return CrewRoleResult.Failed;
        }
        catch (ServerRoleException)
        {
            // The choice is kept: the role is only a sign of it.
            return CrewRoleResult.Failed;
        }
        return wanted is null ? CrewRoleResult.NoRole : member.Roles.Contains(wanted.RoleId) || CrewRules.Usable(book, wanted.RoleId) ? CrewRoleResult.Given : CrewRoleResult.Failed;
    }

    public async Task<Result<CrewRolesPage>> Handle(GetCrewRolesQuery query, CancellationToken cancellationToken)
    {
        if (await books.OpenAsync(query.GuildId, false, cancellationToken) is not { } book)
            return Result.Failure<CrewRolesPage>(Unavailable);
        var roles = await store.RolesAsync(query.GuildId, cancellationToken);
        return new CrewRolesPage((book.BotRights & ServerRights.ManageRoles) != 0, CrewRules.Jobs.Select(job =>
        {
            var set = roles.FirstOrDefault(role => role.Job == job && book.Role(role.RoleId) is not null);
            return new CrewRoleRow(job, set?.RoleId, set?.Made ?? false, CrewRules.Color(job));
        }).ToArray(), book.Census.Roles.Where(role => CrewRules.CanStand(book, role, query.AdminId))
            .Select(role => new CrewRoleChoice(role.Id, role.Name, role.Color, role.Channels, book.Holders(role.Id).Count)).ToArray());
    }

    public async Task<Result> Handle(SaveCrewRolesCommand command, CancellationToken cancellationToken)
    {
        var (guildId, adminId, wishes, _) = command;
        if (wishes.Select(wish => wish.Job).Distinct().Count() != wishes.Count || !wishes.All(wish => Enum.IsDefined(wish.Job)))
            return Result.Failure(WrongJobs);
        if (wishes.Any(wish => wish is { RoleId: null, NewName: { } name } && name.Trim().Length is 0 or > MaxName))
            return Result.Failure(WrongName);
        if (await books.OpenAsync(guildId, true, cancellationToken) is not { } book)
            return Result.Failure(Unavailable);
        if ((book.BotRights & ServerRights.ManageRoles) == 0)
            return Result.Failure(NoRight);
        var before = (await store.RolesAsync(guildId, cancellationToken)).ToDictionary(role => role.Job);
        // A role that stays is fine even if this administrator couldn't have chosen it.
        var chosen = wishes.Where(wish => wish.RoleId is not null && before.GetValueOrDefault(wish.Job)?.RoleId != wish.RoleId).ToArray();
        ulong[] kept = wishes.Select(wish => wish.RoleId).OfType<ulong>().Concat(before.Values.Where(role => wishes.All(wish => wish.Job != role.Job)).Select(role => role.RoleId)).ToArray();
        if (kept.Distinct().Count() != kept.Length || chosen.Any(wish => book.Role(wish.RoleId!.Value) is not { } role || !CrewRules.CanStand(book, role, adminId)))
            return Result.Failure(WrongRole);
        try
        {
            foreach (var wish in wishes)
            {
                var old = before.GetValueOrDefault(wish.Job);
                if (wish.RoleId is { } id)
                {
                    if (id != old?.RoleId)
                        await store.SetRoleAsync(guildId, wish.Job, id, before.Values.Any(role => role.RoleId == id && role.Made), cancellationToken);
                }
                else if (wish.NewName is { } name)
                {
                    // Without any rights of its own: it only says who plays what, and can be mentioned to call them.
                    ulong made = await discord.CreateAsync(guildId, adminId, new RoleDraft(name.Trim(), CrewRules.Color(wish.Job), false, true, 0), cancellationToken);
                    // Saved at once, so a refusal later leaves no role that nobody knows about.
                    await store.SetRoleAsync(guildId, wish.Job, made, true, cancellationToken);
                }
                else if (old is not null)
                    await store.SetRoleAsync(guildId, wish.Job, null, false, cancellationToken);
            }
            var now = await store.RolesAsync(guildId, cancellationToken);
            var dropped = before.Values.Where(role => now.All(item => item.RoleId != role.RoleId) && book.Role(role.RoleId) is not null).ToArray();
            var deleted = dropped.Where(role => role.Made && command.DeleteUnused && book.Block(book.Role(role.RoleId)!, adminId) is null).ToArray();
            foreach (var role in deleted)
                await discord.DeleteAsync(guildId, adminId, role.RoleId, cancellationToken);
            return await GiveAsync(guildId, adminId, now, dropped.Except(deleted).ToArray(), cancellationToken) ? Result.Success() : Result.Failure(Partly);
        }
        catch (ServerRoleException)
        {
            return Result.Failure(Refused);
        }
    }

    /// <summary>Everybody who chose a job gets its role, and loses the one it had before.</summary>
    private async Task<bool> GiveAsync(ulong guildId, ulong adminId, IReadOnlyList<CrewRole> roles, IReadOnlyList<CrewRole> dropped, CancellationToken cancellationToken)
    {
        if (await books.OpenAsync(guildId, true, cancellationToken) is not { } book)
            return false;
        var changes = new List<RoleChange>();
        foreach (var person in await store.MembersAsync(guildId, cancellationToken))
        {
            if (book.Member(person.UserId) is not { } member)
                continue;
            var change = CrewRules.Change(book, roles, member, person.Jobs[0]) ?? new RoleChange(member.Id, [], []);
            ulong[] old = dropped.Where(role => role.Job == person.Jobs[0] && member.Roles.Contains(role.RoleId) && CrewRules.Usable(book, role.RoleId)).Select(role => role.RoleId).ToArray();
            if (change.Add.Count + change.Remove.Count + old.Length > 0)
                changes.Add(change with { Remove = [.. change.Remove, .. old] });
        }
        return changes.Count == 0 || (await discord.ChangeMembersAsync(guildId, adminId, changes, cancellationToken)).Count == 0;
    }
}
