using System.Globalization;
using System.Text.RegularExpressions;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Roles;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Roles;

public enum RoleShown { Auto, Always, Never }

/// <param name="Rights">Everything it gives, also what everybody has.</param>
/// <param name="Extra">The rights it adds to everybody's.</param>
/// <param name="People">Who has it, without bots.</param>
/// <param name="Shown">Whether profiles show it now.</param>
/// <param name="Choice">What an administrator decided about that.</param>
/// <param name="Block">Why it can't be changed here; null when it can.</param>
/// <param name="CanGive">Whether it can be given and taken here.</param>
/// <param name="OwnerOf">The member whose own rights it carries.</param>
public sealed record RoleRow(ulong Id, string Name, string? Color, bool Hoisted, bool Mentionable, RoleKind Kind, IReadOnlyList<string> Rights, IReadOnlyList<string> Extra,
    IReadOnlyList<ulong> People, int Channels, IReadOnlyList<RoleUse> Uses, bool Shown, RoleShown Choice, RoleBlock? Block, bool CanGive, ulong? OwnerOf);

/// <param name="Roles">Highest first.</param>
/// <param name="Badges">The ones profiles show.</param>
/// <param name="Rights">What they may do on the whole server.</param>
/// <param name="Rented">Roles they rent for coins now; those end with the rental.</param>
public sealed record RolePerson(ulong UserId, bool Owner, IReadOnlyList<ulong> Roles, IReadOnlyList<ulong> Badges, IReadOnlyList<string> Rights, IReadOnlyList<ulong> Rented);

/// <param name="Id">Set on the ones administrators saved.</param>
/// <param name="Key">Names a ready-made one in the texts.</param>
public sealed record RolePreset(Guid? Id, string? Key, string? Name, IReadOnlyList<string> Rights);

/// <param name="CanManage">HappyMix has the Manage Roles permission.</param>
/// <param name="Complete">False when Discord didn't give the whole member list.</param>
/// <param name="CanGrant">The rights HappyMix has itself; it can't give others.</param>
public sealed record RolesPage(bool CanManage, bool Complete, ulong EveryoneId, IReadOnlyList<string> CanGrant, IReadOnlyList<ServerRight> Catalog, IReadOnlyList<RoleRow> Roles,
    IReadOnlyList<RolePerson> People, IReadOnlyList<RoleAdvice> Advice, IReadOnlyList<RolePreset> Presets);

/// <summary>What will happen when someone gets exactly the chosen rights.</summary>
/// <param name="Remove">Roles they lose.</param>
/// <param name="Own">The rights their own role will hold.</param>
/// <param name="Stuck">Rights that stay although they weren't chosen.</param>
/// <param name="Lacking">Chosen rights HappyMix can't give.</param>
public sealed record RightsPreview(IReadOnlyList<ulong> Remove, IReadOnlyList<string> Own, IReadOnlyList<string> Stuck, IReadOnlyList<string> Lacking);

public sealed record GetRolesPageQuery(ulong GuildId, ulong AdminId) : IQuery<RolesPage>;

/// <summary>The roles worth showing next to every member's name. Empty when Discord can't be read.</summary>
public sealed record GetRoleBadgesQuery(ulong GuildId) : IQuery<IReadOnlyDictionary<ulong, IReadOnlyList<RoleBadge>>>;

/// <param name="RoleId">Null for a new role.</param>
public sealed record SaveRoleCommand(ulong GuildId, ulong AdminId, ulong? RoleId, string Name, string? Color, bool Hoisted, bool Mentionable, IReadOnlyList<string> Rights,
    RoleShown Shown) : ICommand<ulong>;

public sealed record DeleteRoleCommand(ulong GuildId, ulong AdminId, ulong RoleId) : ICommand;

/// <summary>Everybody with the role gets the other one instead, and the role is deleted.</summary>
public sealed record MergeRolesCommand(ulong GuildId, ulong AdminId, ulong RoleId, ulong Into) : ICommand;

public sealed record SetRolePeopleCommand(ulong GuildId, ulong AdminId, ulong RoleId, IReadOnlyList<ulong> Add, IReadOnlyList<ulong> Remove) : ICommand;

public sealed record SetPersonRolesCommand(ulong GuildId, ulong AdminId, ulong UserId, IReadOnlyList<ulong> Add, IReadOnlyList<ulong> Remove) : ICommand;

public sealed record PreviewRightsQuery(ulong GuildId, ulong AdminId, ulong UserId, IReadOnlyList<string> Rights) : IQuery<RightsPreview>;

/// <summary>Gives someone exactly these rights, see <see cref="RightsPlanner"/>.</summary>
public sealed record SetPersonRightsCommand(ulong GuildId, ulong AdminId, ulong UserId, IReadOnlyList<string> Rights) : ICommand;

public sealed record DismissRoleAdviceCommand(ulong GuildId, string Key, bool Dismissed) : ICommand;

public sealed record SaveRolePresetCommand(ulong GuildId, string Name, IReadOnlyList<string> Rights) : ICommand;

public sealed record RemoveRolePresetCommand(ulong GuildId, Guid Id) : ICommand;

internal sealed partial class RoleHandlers(RoleBooks books, IServerRoles discord, IRoleStore store, IClock clock) : IQueryHandler<GetRolesPageQuery, RolesPage>,
    IQueryHandler<GetRoleBadgesQuery, IReadOnlyDictionary<ulong, IReadOnlyList<RoleBadge>>>, ICommandHandler<SaveRoleCommand, ulong>, ICommandHandler<DeleteRoleCommand>,
    ICommandHandler<MergeRolesCommand>, ICommandHandler<SetRolePeopleCommand>, ICommandHandler<SetPersonRolesCommand>, IQueryHandler<PreviewRightsQuery, RightsPreview>,
    ICommandHandler<SetPersonRightsCommand>, ICommandHandler<DismissRoleAdviceCommand>, ICommandHandler<SaveRolePresetCommand>, ICommandHandler<RemoveRolePresetCommand>
{
    private const int MaxName = 100, MaxPresets = 20, MaxPresetName = 40;

    private static readonly ErrorDescriptor Unavailable = new("Roles.Unavailable", "Roles_Unavailable"), Gone = new("Roles.Gone", "Roles_Gone"),
        Invalid = new("Roles.Invalid", "Roles_Invalid"), NoMember = new("Roles.NoMember", "Roles_NoMember"), Lacking = new("Roles.Lacking", "Roles_Lacking"),
        InUse = new("Roles.InUse", "Roles_InUse"), HasChannels = new("Roles.HasChannels", "Roles_HasChannels"), NotGiven = new("Roles.NotGiven", "Roles_NotGiven"),
        Rented = new("Roles.Rented", "Roles_Rented"), Owner = new("Roles.Owner", "Roles_Owner"), Refused = new("Roles.Refused", "Roles_Refused"),
        Partly = new("Roles.Partly", "Roles_Partly"), PresetInvalid = new("Roles.Preset", "Roles_Preset");

    public async Task<Result<RolesPage>> Handle(GetRolesPageQuery query, CancellationToken cancellationToken)
    {
        if (await books.OpenAsync(query.GuildId, false, cancellationToken) is not { } book)
            return Result.Failure<RolesPage>(Unavailable);
        var (census, notes) = (book.Census, book.Notes);
        var owners = notes.Personal.ToDictionary(pair => pair.Value, pair => pair.Key);
        var rows = census.Roles.Select(role => new RoleRow(role.Id, role.Name, role.Color, role.Hoisted, role.Mentionable, book.Kind(role), ServerRights.Keys(role.Rights),
            ServerRights.Keys(book.Extra(role)), role.Id == census.GuildId ? [] : book.Holders(role.Id).Select(person => person.Id).ToArray(), role.Channels, book.Uses[role.Id].ToArray(),
            book.Shown(role), notes.Shown.TryGetValue(role.Id, out bool shown) ? shown ? RoleShown.Always : RoleShown.Never : RoleShown.Auto,
            book.Block(role, query.AdminId), book.CanGive(role, query.AdminId), owners.TryGetValue(role.Id, out ulong owner) ? owner : null)).ToArray();
        var people = book.People.OrderBy(person => person.Name, StringComparer.CurrentCultureIgnoreCase).Select(person => new RolePerson(person.Id, person.Id == census.OwnerId,
            census.Roles.Where(role => person.Roles.Contains(role.Id)).Select(role => role.Id).ToArray(), book.Badges(person.Id).Select(badge => badge.Id).ToArray(),
            ServerRights.Keys(book.RightsOf(person.Id)), person.Roles.Where(role => book.Rented(person.Id, role)).ToArray())).ToArray();
        var presets = RolePresets.All.Select(preset => new RolePreset(null, preset.Key, null, ServerRights.Keys(preset.Rights)))
            .Concat(notes.Presets.Select(preset => new RolePreset(preset.Id, null, preset.Name, ServerRights.Keys(preset.Rights)))).ToArray();
        return new RolesPage((book.BotRights & ServerRights.ManageRoles) != 0, census.Complete, census.GuildId, ServerRights.Keys(book.BotRights), ServerRights.All, rows, people,
            RoleAdvisor.Advise(book, clock.UtcNow), presets);
    }

    public async Task<Result<IReadOnlyDictionary<ulong, IReadOnlyList<RoleBadge>>>> Handle(GetRoleBadgesQuery query, CancellationToken cancellationToken) =>
        Result.Success<IReadOnlyDictionary<ulong, IReadOnlyList<RoleBadge>>>(await books.OpenAsync(query.GuildId, false, cancellationToken) is { } book
            ? book.People.ToDictionary(person => person.Id, person => book.Badges(person.Id)) : new Dictionary<ulong, IReadOnlyList<RoleBadge>>());

    public async Task<Result<ulong>> Handle(SaveRoleCommand command, CancellationToken cancellationToken)
    {
        string name = command.Name.Trim();
        if (name.Length is 0 or > MaxName || command.Color is { } color && !Hex().IsMatch(color) || ServerRights.Bits(command.Rights) is not { } rights)
            return Result.Failure<ulong>(Invalid);
        if (await books.OpenAsync(command.GuildId, true, cancellationToken) is not { } book)
            return Result.Failure<ulong>(Unavailable);
        GuildRole? before = null;
        if (command.RoleId is { } roleId)
        {
            before = book.Role(roleId);
            if (before is null)
                return Result.Failure<ulong>(Gone);
            // Permissions the panel doesn't list stay as they are.
            rights |= before.Rights & ~ServerRights.Known;
            if (book.Block(before, command.AdminId) is { } block)
            {
                if (before.Id == command.GuildId || (name, command.Color, command.Hoisted, command.Mentionable, rights) != (before.Name.Trim(), before.Color, before.Hoisted, before.Mentionable, before.Rights))
                    return Result.Failure<ulong>(Blocked(block));
                // Whether profiles show it is HappyMix's own choice, Discord has no say in it.
                await ShowAsync(command, before.Id, cancellationToken);
                return Result.Success(before.Id);
            }
        }
        else if ((book.BotRights & ServerRights.ManageRoles) == 0)
            return Result.Failure<ulong>(Blocked(RoleBlock.NoRight));
        if ((rights & ~(before?.Rights ?? 0) & ~book.BotRights) != 0)
            return Result.Failure<ulong>(Lacking);
        return await ChangeAsync(async () =>
        {
            var draft = new RoleDraft(name, command.Color, command.Hoisted, command.Mentionable, rights);
            ulong id;
            if (before is null)
                id = await discord.CreateAsync(command.GuildId, command.AdminId, draft, cancellationToken);
            else
            {
                // Everyone's role has only rights.
                await discord.UpdateAsync(command.GuildId, command.AdminId, before,
                    before.Id == command.GuildId ? new RoleDraft(before.Name, before.Color, before.Hoisted, before.Mentionable, rights) : draft, cancellationToken);
                id = before.Id;
            }
            if (id != command.GuildId)
                await ShowAsync(command, id, cancellationToken);
            return Result.Success(id);
        }, Result.Failure<ulong>);
    }

    public async Task<Result> Handle(DeleteRoleCommand command, CancellationToken cancellationToken)
    {
        var (book, role, error) = await FindAsync(command.GuildId, command.AdminId, command.RoleId, cancellationToken);
        if (error is not null || book is null || role is null || role.Id == command.GuildId)
            return Result.Failure(error ?? Invalid);
        if (book.Uses[role.Id].Any())
            return Result.Failure(InUse);
        return await ChangeAsync(async () =>
        {
            await discord.DeleteAsync(command.GuildId, command.AdminId, role.Id, cancellationToken);
            await store.ForgetAsync(command.GuildId, role.Id, cancellationToken);
            return Result.Success();
        }, Result.Failure);
    }

    public async Task<Result> Handle(MergeRolesCommand command, CancellationToken cancellationToken)
    {
        var (book, role, error) = await FindAsync(command.GuildId, command.AdminId, command.RoleId, cancellationToken);
        if (error is not null || book is null || role is null)
            return Result.Failure(error ?? Invalid);
        if (book.Role(command.Into) is not { } into)
            return Result.Failure(Gone);
        if (book.Block(into, command.AdminId) is { } block)
            return Result.Failure(Blocked(block));
        if (role.Id == into.Id || !book.CanGive(role, command.AdminId) || !book.CanGive(into, command.AdminId) || !book.Census.Complete)
            return Result.Failure(NotGiven);
        if (book.Uses[role.Id].Any())
            return Result.Failure(InUse);
        if (role.Channels > 0)
            return Result.Failure(HasChannels);
        // Bots with the role move too.
        var changes = book.Census.Members.Where(member => member.Roles.Contains(role.Id) && !member.Roles.Contains(into.Id))
            .Select(member => new RoleChange(member.Id, [into.Id], [])).ToArray();
        return await ChangeAsync(async () =>
        {
            // The old role goes only when everybody has the new one.
            if ((await discord.ChangeMembersAsync(command.GuildId, command.AdminId, changes, cancellationToken)).Count > 0)
                return Result.Failure(Partly);
            await discord.DeleteAsync(command.GuildId, command.AdminId, role.Id, cancellationToken);
            await store.ForgetAsync(command.GuildId, role.Id, cancellationToken);
            return Result.Success();
        }, Result.Failure);
    }

    public async Task<Result> Handle(SetRolePeopleCommand command, CancellationToken cancellationToken)
    {
        var (book, role, error) = await FindAsync(command.GuildId, command.AdminId, command.RoleId, cancellationToken);
        if (error is not null || book is null || role is null)
            return Result.Failure(error ?? Invalid);
        return await GiveAsync(book, command.AdminId, command.Add.Except(command.Remove).Select(id => new RoleChange(id, [role.Id], []))
            .Concat(command.Remove.Distinct().Select(id => new RoleChange(id, [], [role.Id]))).ToArray(), cancellationToken);
    }

    public async Task<Result> Handle(SetPersonRolesCommand command, CancellationToken cancellationToken)
    {
        if (await books.OpenAsync(command.GuildId, true, cancellationToken) is not { } book)
            return Result.Failure(Unavailable);
        return await GiveAsync(book, command.AdminId, [new RoleChange(command.UserId, command.Add.Except(command.Remove).ToArray(), command.Remove.Distinct().ToArray())], cancellationToken);
    }

    public async Task<Result<RightsPreview>> Handle(PreviewRightsQuery query, CancellationToken cancellationToken)
    {
        var (_, _, plan, error) = await PlanAsync(query.GuildId, query.AdminId, query.UserId, query.Rights, false, cancellationToken);
        return plan is null ? Result.Failure<RightsPreview>(error ?? Invalid)
            : new RightsPreview(plan.Remove, ServerRights.Keys(plan.Own), ServerRights.Keys(plan.Stuck), ServerRights.Keys(plan.Lacking));
    }

    public async Task<Result> Handle(SetPersonRightsCommand command, CancellationToken cancellationToken)
    {
        var (guildId, adminId, userId, rights) = command;
        var (book, member, plan, error) = await PlanAsync(guildId, adminId, userId, rights, true, cancellationToken);
        if (book is null || member is null || plan is null)
            return Result.Failure(error ?? Invalid);
        if (plan.Lacking != 0)
            return Result.Failure(Lacking);
        var own = book.Notes.Personal.TryGetValue(userId, out ulong personal) ? book.Role(personal) : null;
        if ((own is not null || plan.Own != 0) && (book.BotRights & ServerRights.ManageRoles) == 0)
            return Result.Failure(Blocked(RoleBlock.NoRight));
        if (own is not null && book.Block(own, adminId) is { } block)
            return Result.Failure(Blocked(block));
        return await ChangeAsync(async () =>
        {
            ulong? created = null;
            var add = new List<ulong>();
            if (plan.Own != 0)
            {
                if (own is null)
                {
                    created = await discord.CreateAsync(guildId, adminId, new RoleDraft(OwnName(member.Name), null, false, false, plan.Own), cancellationToken);
                    await store.SetPersonalAsync(guildId, userId, created, cancellationToken);
                    add.Add(created.Value);
                }
                else
                {
                    // Nobody else may gain from a role that carries one member's rights.
                    if (book.Census.Members.Where(other => other.Id != userId && other.Roles.Contains(own.Id)).Select(other => new RoleChange(other.Id, [], [own.Id])).ToArray() is { Length: > 0 } others
                        && (await discord.ChangeMembersAsync(guildId, adminId, others, cancellationToken)).Count > 0)
                        return Result.Failure(Partly);
                    if (own.Rights != plan.Own)
                        await discord.UpdateAsync(guildId, adminId, own, new RoleDraft(own.Name, own.Color, own.Hoisted, own.Mentionable, plan.Own), cancellationToken);
                    if (!member.Roles.Contains(own.Id))
                        add.Add(own.Id);
                }
            }
            if ((add.Count > 0 || plan.Remove.Count > 0)
                && (await discord.ChangeMembersAsync(guildId, adminId, [new RoleChange(userId, add, plan.Remove)], cancellationToken)).Count > 0)
            {
                if (created is { } unneeded)
                {
                    await discord.DeleteAsync(guildId, adminId, unneeded, cancellationToken);
                    await store.ForgetAsync(guildId, unneeded, cancellationToken);
                }
                return Result.Failure(Refused);
            }
            if (plan.Own == 0 && own is not null)
            {
                await discord.DeleteAsync(guildId, adminId, own.Id, cancellationToken);
                await store.ForgetAsync(guildId, own.Id, cancellationToken);
            }
            return Result.Success();
        }, Result.Failure);
    }

    public async Task<Result> Handle(DismissRoleAdviceCommand command, CancellationToken cancellationToken)
    {
        await store.SetDismissedAsync(command.GuildId, command.Key, command.Dismissed, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(SaveRolePresetCommand command, CancellationToken cancellationToken)
    {
        string name = command.Name.Trim();
        var saved = (await store.GetAsync(command.GuildId, cancellationToken)).Presets;
        // The same name again changes the preset.
        var same = saved.FirstOrDefault(preset => string.Equals(preset.Name, name, StringComparison.OrdinalIgnoreCase));
        if (name.Length is 0 or > MaxPresetName || ServerRights.Bits(command.Rights) is not { } rights || same is null && saved.Count >= MaxPresets)
            return Result.Failure(PresetInvalid);
        await store.SavePresetAsync(command.GuildId, new SavedPreset(same?.Id ?? Guid.NewGuid(), name, rights), cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(RemoveRolePresetCommand command, CancellationToken cancellationToken)
    {
        await store.RemovePresetAsync(command.GuildId, command.Id, cancellationToken);
        return Result.Success();
    }

    private Task ShowAsync(SaveRoleCommand command, ulong roleId, CancellationToken cancellationToken) =>
        store.SetShownAsync(command.GuildId, roleId, command.Shown == RoleShown.Auto ? null : command.Shown == RoleShown.Always, cancellationToken);

    private async Task<Result> GiveAsync(RoleBook book, ulong adminId, IReadOnlyList<RoleChange> changes, CancellationToken cancellationToken)
    {
        var needed = new List<RoleChange>();
        foreach (var change in changes)
        {
            if (book.Member(change.UserId) is not { IsBot: false } member)
                return Result.Failure(NoMember);
            foreach (ulong id in change.Add.Concat(change.Remove))
            {
                if (book.Role(id) is not { } role)
                    return Result.Failure(Gone);
                if (book.Block(role, adminId) is { } block)
                    return Result.Failure(Blocked(block));
                // A personal role is only for its member.
                bool foreign = change.Add.Contains(id) && book.Kind(role) == RoleKind.Personal && book.Notes.Personal.GetValueOrDefault(member.Id) != id;
                if (!book.CanGive(role, adminId) || foreign)
                    return Result.Failure(NotGiven);
            }
            if (change.Remove.Any(id => book.Rented(member.Id, id)))
                return Result.Failure(Rented);
            var (add, remove) = (change.Add.Where(id => !member.Roles.Contains(id)).ToArray(), change.Remove.Where(member.Roles.Contains).ToArray());
            if (add.Length + remove.Length > 0)
                needed.Add(new RoleChange(member.Id, add, remove));
        }
        return await ChangeAsync(async () => needed.Count == 0 || (await discord.ChangeMembersAsync(book.Census.GuildId, adminId, needed, cancellationToken)).Count == 0
            ? Result.Success() : Result.Failure(needed.Count == 1 ? Refused : Partly), Result.Failure);
    }

    private async Task<(RoleBook? Book, RoleHolder? Member, RightsPlan? Plan, ErrorDescriptor? Error)> PlanAsync(ulong guildId, ulong adminId, ulong userId, IReadOnlyList<string> rights,
        bool fresh, CancellationToken cancellationToken)
    {
        if (ServerRights.Bits(rights) is not { } wanted)
            return (null, null, null, Invalid);
        if (await books.OpenAsync(guildId, fresh, cancellationToken) is not { } book)
            return (null, null, null, Unavailable);
        if (book.Member(userId) is not { IsBot: false } member)
            return (book, null, null, NoMember);
        return userId == book.Census.OwnerId ? (book, member, null, Owner) : (book, member, RightsPlanner.Plan(book, member, wanted, adminId), null);
    }

    private async Task<(RoleBook? Book, GuildRole? Role, ErrorDescriptor? Error)> FindAsync(ulong guildId, ulong adminId, ulong roleId, CancellationToken cancellationToken)
    {
        if (await books.OpenAsync(guildId, true, cancellationToken) is not { } book)
            return (null, null, Unavailable);
        if (book.Role(roleId) is not { } role)
            return (book, null, Gone);
        return (book, role, book.Block(role, adminId) is { } block ? Blocked(block) : null);
    }

    private static async Task<T> ChangeAsync<T>(Func<Task<T>> change, Func<ErrorDescriptor, T> failed)
    {
        try
        {
            return await change();
        }
        catch (ServerRoleException)
        {
            return failed(Refused);
        }
    }

    private static ErrorDescriptor Blocked(RoleBlock block) => new("Roles." + block, "Roles_Block" + block);

    private static string OwnName(string member) => string.Create(CultureInfo.InvariantCulture, $"{(member.Length > 80 ? member[..80] : member)} · HappyMix");

    [GeneratedRegex("^#[0-9a-f]{6}$")]
    private static partial Regex Hex();
}
