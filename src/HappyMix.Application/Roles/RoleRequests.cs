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
/// <param name="Original">The role it stands for with fewer rights, when HappyMix made it for that.</param>
/// <param name="Label">It only decorates: a paid role or one without rights.</param>
/// <param name="Look">How the dashboard dresses it; null for plain.</param>
/// <param name="LookChoice">What an administrator chose, "none" included; null for the usual look.</param>
/// <param name="Set">The set it follows: the key of a ready one or the id of a saved one.</param>
/// <param name="Strays">Its rights aren't those of the set any more.</param>
/// <param name="Above">The role it can be moved right below in Discord, to stand under the administrators; only for labels.</param>
/// <param name="Lock">Why it can't be put elsewhere in the list; null when it can, and for the role of everybody.</param>
public sealed record RoleRow(ulong Id, string Name, string? Color, bool Hoisted, bool Mentionable, RoleKind Kind, IReadOnlyList<string> Rights, IReadOnlyList<string> Extra,
    IReadOnlyList<ulong> People, int Channels, IReadOnlyList<RoleUse> Uses, bool Shown, RoleShown Choice, RoleBlock? Block, bool CanGive, ulong? Original,
    bool Label, string? Look, string? LookChoice, string? Set, bool Strays, ulong? Above, RoleLock? Lock);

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
    IReadOnlyList<RolePerson> People, IReadOnlyList<RoleAdvice> Advice, IReadOnlyList<RolePreset> Presets, IReadOnlyList<string> Looks);

/// <summary>What will happen when someone gets exactly the chosen rights.</summary>
/// <param name="Remove">Roles they lose.</param>
/// <param name="Add">Roles of the server they get, because those fit exactly.</param>
/// <param name="Own">The rights of the role HappyMix makes for this.</param>
/// <param name="Original">The role that one stands for, with its look and channels.</param>
/// <param name="Makes">Whether HappyMix has to make a role; false too when one that was made for somebody else is the same.</param>
/// <param name="Shares">They get a role that was made for somebody else.</param>
/// <param name="Stuck">Rights that stay although they weren't chosen.</param>
/// <param name="Lacking">Chosen rights HappyMix can't give.</param>
/// <param name="Closed">Roles whose channel rules they lose.</param>
public sealed record RightsPreview(IReadOnlyList<ulong> Remove, IReadOnlyList<ulong> Add, IReadOnlyList<string> Own, ulong? Original, bool Makes, bool Shares, IReadOnlyList<string> Stuck,
    IReadOnlyList<string> Lacking, IReadOnlyList<ulong> Closed);

public sealed record GetRolesPageQuery(ulong GuildId, ulong AdminId) : IQuery<RolesPage>;

/// <summary>The roles worth showing next to every member's name. Empty when Discord can't be read.</summary>
public sealed record GetRoleBadgesQuery(ulong GuildId) : IQuery<IReadOnlyDictionary<ulong, IReadOnlyList<RoleBadge>>>;

/// <param name="RoleId">Null for a new role.</param>
/// <param name="Set">The set it follows from now on; null for none.</param>
/// <param name="Look">One of <see cref="RoleLooks"/>, "none", or null for the usual one.</param>
public sealed record SaveRoleCommand(ulong GuildId, ulong AdminId, ulong? RoleId, string Name, string? Color, bool Hoisted, bool Mentionable, IReadOnlyList<string> Rights,
    RoleShown Shown, string? Set = null, string? Look = null) : ICommand<ulong>;

/// <summary>Gives a role exactly the rights of a set, and makes it follow that set. Without a set, the one it follows already.</summary>
public sealed record ResetRoleCommand(ulong GuildId, ulong AdminId, ulong RoleId, string? Set) : ICommand;

/// <summary>Moves a label right below the administrators' roles in Discord.</summary>
public sealed record RaiseLabelCommand(ulong GuildId, ulong AdminId, ulong RoleId) : ICommand;

/// <summary>Whether the roles can be put in this order without changing anybody's rights; nothing is changed yet.</summary>
/// <param name="Before">The order it was made from: every role but @everyone, highest first.</param>
public sealed record CheckRoleOrderQuery(ulong GuildId, ulong AdminId, IReadOnlyList<ulong> Before, IReadOnlyList<ulong> Order) : IQuery<RoleOrderCheck>;

/// <summary>Puts the roles in this order in Discord, unless that changes what somebody may do to others.</summary>
/// <param name="Before">The order it was made from: every role but @everyone, highest first.</param>
public sealed record SetRoleOrderCommand(ulong GuildId, ulong AdminId, IReadOnlyList<ulong> Before, IReadOnlyList<ulong> Order) : ICommand;

/// <summary>Looks of roles by id, for showing them without the rest.</summary>
public sealed record GetRoleLooksQuery(ulong GuildId) : IQuery<IReadOnlyDictionary<ulong, string>>;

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
    ICommandHandler<SetPersonRightsCommand>, ICommandHandler<DismissRoleAdviceCommand>, ICommandHandler<SaveRolePresetCommand>, ICommandHandler<RemoveRolePresetCommand>,
    ICommandHandler<ResetRoleCommand>, ICommandHandler<RaiseLabelCommand>, IQueryHandler<CheckRoleOrderQuery, RoleOrderCheck>,
    ICommandHandler<SetRoleOrderCommand>, IQueryHandler<GetRoleLooksQuery, IReadOnlyDictionary<ulong, string>>
{
    private const int MaxName = 100, MaxPresets = 20, MaxPresetName = 40;

    private static readonly ErrorDescriptor Unavailable = new("Roles.Unavailable", "Roles_Unavailable"), Gone = new("Roles.Gone", "Roles_Gone"),
        Invalid = new("Roles.Invalid", "Roles_Invalid"), NoMember = new("Roles.NoMember", "Roles_NoMember"), Lacking = new("Roles.Lacking", "Roles_Lacking"),
        InUse = new("Roles.InUse", "Roles_InUse"), HasChannels = new("Roles.HasChannels", "Roles_HasChannels"), NotGiven = new("Roles.NotGiven", "Roles_NotGiven"),
        Rented = new("Roles.Rented", "Roles_Rented"), Owner = new("Roles.Owner", "Roles_Owner"), Refused = new("Roles.Refused", "Roles_Refused"),
        Partly = new("Roles.Partly", "Roles_Partly"), PresetInvalid = new("Roles.Preset", "Roles_Preset"),
        LabelOnly = new("Roles.LabelOnly", "Roles_LabelOnly"), NoSet = new("Roles.NoSet", "Roles_NoSet"),
        Stale = new("Roles.Stale", "Roles_Stale"), OtherOrder = new("Roles.OtherOrder", "Roles_OtherOrder");

    public async Task<Result<RolesPage>> Handle(GetRolesPageQuery query, CancellationToken cancellationToken)
    {
        if (await books.OpenAsync(query.GuildId, false, cancellationToken) is not { } book)
            return Result.Failure<RolesPage>(Unavailable);
        var (census, notes) = (book.Census, book.Notes);
        var rows = census.Roles.Select(role => new RoleRow(role.Id, role.Name, role.Color, role.Hoisted, role.Mentionable, book.Kind(role), ServerRights.Keys(role.Rights),
            ServerRights.Keys(book.Extra(role)), role.Id == census.GuildId ? [] : book.Holders(role.Id).Select(person => person.Id).ToArray(), role.Channels, book.Uses[role.Id].ToArray(),
            book.Shown(role), notes.Shown.TryGetValue(role.Id, out bool shown) ? shown ? RoleShown.Always : RoleShown.Never : RoleShown.Auto,
            book.Block(role, query.AdminId), book.CanGive(role, query.AdminId), book.Original(role.Id)?.Id, book.Label(role), book.Look(role),
            notes.Looks.GetValueOrDefault(role.Id), book.SetRights(role.Id) is null ? null : notes.Sets[role.Id], book.Strays(role),
            book.Label(role) && book.Block(role, query.AdminId) is null ? book.Above(role, query.AdminId)?.Id : null,
            role.Id == census.GuildId ? null : book.Lock(role, query.AdminId))).ToArray();
        var people = book.People.OrderBy(person => person.Name, StringComparer.CurrentCultureIgnoreCase).Select(person => new RolePerson(person.Id, person.Id == census.OwnerId,
            census.Roles.Where(role => person.Roles.Contains(role.Id)).Select(role => role.Id).ToArray(), book.Badges(person.Id).Select(badge => badge.Id).ToArray(),
            ServerRights.Keys(book.RightsOf(person.Id)), person.Roles.Where(role => book.Rented(person.Id, role)).ToArray())).ToArray();
        var presets = RolePresets.All.Select(preset => new RolePreset(null, preset.Key, null, ServerRights.Keys(preset.Rights)))
            .Concat(notes.Presets.Select(preset => new RolePreset(preset.Id, null, preset.Name, ServerRights.Keys(preset.Rights)))).ToArray();
        return new RolesPage((book.BotRights & ServerRights.ManageRoles) != 0, census.Complete, census.GuildId, ServerRights.Keys(book.BotRights), ServerRights.All, rows, people,
            RoleAdvisor.Advise(book, clock.UtcNow), presets, RoleLooks.All);
    }

    public async Task<Result<IReadOnlyDictionary<ulong, IReadOnlyList<RoleBadge>>>> Handle(GetRoleBadgesQuery query, CancellationToken cancellationToken) =>
        Result.Success<IReadOnlyDictionary<ulong, IReadOnlyList<RoleBadge>>>(await books.OpenAsync(query.GuildId, false, cancellationToken) is { } book
            ? book.People.ToDictionary(person => person.Id, person => book.Badges(person.Id)) : new Dictionary<ulong, IReadOnlyList<RoleBadge>>());

    public async Task<Result<ulong>> Handle(SaveRoleCommand command, CancellationToken cancellationToken)
    {
        string name = command.Name.Trim();
        if (name.Length is 0 or > MaxName || command.Color is { } color && !Hex().IsMatch(color) || ServerRights.Bits(command.Rights) is not { } rights
            || command.Look is { } look && look != RoleLooks.None && !RoleLooks.All.Contains(look))
            return Result.Failure<ulong>(Invalid);
        if (await books.OpenAsync(command.GuildId, true, cancellationToken) is not { } book)
            return Result.Failure<ulong>(Unavailable);
        if (command.Set is { } set && RolePresets.Rights(set, book.Notes.Presets) is null)
            return Result.Failure<ulong>(NoSet);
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
        // Labels and paid roles only decorate: they never gain rights.
        ulong gained = rights & ~(before?.Rights ?? 0) & ~book.Everyone;
        if (before is not null && gained != 0 && book.Uses[before.Id].Any(use => use.Kind == RoleUseKind.Shop) || command.Set == RolePresets.Display && (rights & ServerRights.Known & ~book.Everyone) != 0)
            return Result.Failure<ulong>(LabelOnly);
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
            {
                await ShowAsync(command, id, cancellationToken);
                await store.SetFollowedAsync(command.GuildId, id, command.Set, cancellationToken);
            }
            if (before is not null)
                await FollowAsync(book, command.AdminId, before, draft, cancellationToken);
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
        var (book, _, plan, error) = await PlanAsync(query.GuildId, query.AdminId, query.UserId, query.Rights, false, cancellationToken);
        return plan is null || book is null ? Result.Failure<RightsPreview>(error ?? Invalid)
            : new RightsPreview(plan.Remove, plan.Add, ServerRights.Keys(plan.Own ?? 0), plan.Base, plan.Own is not null && plan.Shared is null, plan.Shared is { } role && !IsTheirs(book, query.UserId, role),
                ServerRights.Keys(plan.Stuck), ServerRights.Keys(plan.Lacking), plan.Closed);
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
        if ((own is not null || plan.Own is not null) && (book.BotRights & ServerRights.ManageRoles) == 0)
            return Result.Failure(Blocked(RoleBlock.NoRight));
        if (own is not null && plan.Shared != own.Id && book.Block(own, adminId) is { } block)
            return Result.Failure(Blocked(block));
        return await ChangeAsync(async () =>
        {
            ulong? created = null, target = plan.Shared;
            if (plan.Own is { } holds && target is null)
            {
                var original = plan.Base is { } id ? book.Role(id) : null;
                target = created = original is null
                    ? await discord.CreateAsync(guildId, adminId, new RoleDraft(OwnName(member.Name), null, false, false, holds), cancellationToken)
                    : await discord.CreateCopyAsync(guildId, adminId, original, new RoleDraft(OwnName(original.Name), original.Color, original.Hoisted, false, holds),
                        book.Extra(original) & ~holds, cancellationToken);
                if (original is not null)
                    await store.SetCopyAsync(guildId, created.Value, original.Id, cancellationToken);
            }
            ulong[] add = plan.Add.Concat(target is { } made ? [made] : []).Where(id => !member.Roles.Contains(id)).ToArray();
            ulong[] remove = plan.Remove.Concat(own is not null && own.Id != target ? [own.Id] : []).Where(member.Roles.Contains).ToArray();
            if (add.Length + remove.Length > 0 && (await discord.ChangeMembersAsync(guildId, adminId, [new RoleChange(userId, add, remove)], cancellationToken)).Count > 0)
            {
                if (created is { } unneeded)
                {
                    await discord.DeleteAsync(guildId, adminId, unneeded, cancellationToken);
                    await store.ForgetAsync(guildId, unneeded, cancellationToken);
                }
                return Result.Failure(Refused);
            }
            await store.SetPersonalAsync(guildId, userId, target, cancellationToken);
            // The role they had goes too, unless somebody else shares it.
            if (own is not null && own.Id != target && IsTheirs(book, userId, own.Id))
            {
                await discord.DeleteAsync(guildId, adminId, own.Id, cancellationToken);
                await store.ForgetAsync(guildId, own.Id, cancellationToken);
            }
            return Result.Success();
        }, Result.Failure);
    }

    /// <summary>Whether nobody else has the role HappyMix made.</summary>
    private static bool IsTheirs(RoleBook book, ulong userId, ulong roleId) =>
        book.Notes.Personal.All(pair => pair.Value != roleId || pair.Key == userId) && book.Census.Members.All(member => member.Id == userId || !member.Roles.Contains(roleId));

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

    private async Task ShowAsync(SaveRoleCommand command, ulong roleId, CancellationToken cancellationToken)
    {
        await store.SetShownAsync(command.GuildId, roleId, command.Shown == RoleShown.Auto ? null : command.Shown == RoleShown.Always, cancellationToken);
        await store.SetLookAsync(command.GuildId, roleId, command.Look, cancellationToken);
    }

    /// <summary>Copies of a role keep up with it: they get and lose the same rights and look the same, but never become administrators this way.</summary>
    private async Task FollowAsync(RoleBook book, ulong adminId, GuildRole before, RoleDraft now, CancellationToken cancellationToken)
    {
        ulong gained = now.Rights & ~before.Rights & ~ServerRights.Administrator, lost = before.Rights & ~now.Rights;
        foreach (var copy in book.Made.Where(role => book.Original(role.Id) == before && book.Block(role, adminId) is null))
            await discord.UpdateAsync(book.Census.GuildId, adminId, copy, new RoleDraft(OwnName(now.Name), now.Color, now.Hoisted, false, (copy.Rights | gained) & ~lost), cancellationToken);
    }

    public async Task<Result> Handle(ResetRoleCommand command, CancellationToken cancellationToken)
    {
        if (await books.OpenAsync(command.GuildId, true, cancellationToken) is not { } book)
            return Result.Failure(Unavailable);
        if (book.Role(command.RoleId) is not { } role)
            return Result.Failure(Gone);
        // A paid role has only one set that fits it.
        string? set = command.Set ?? book.Notes.Sets.GetValueOrDefault(role.Id) ?? (book.Kind(role) == RoleKind.Shop ? RolePresets.Display : null);
        if (role.Id == command.GuildId || set is null || RolePresets.Rights(set, book.Notes.Presets) is not { } rights)
            return Result.Failure(NoSet);
        var shown = book.Notes.Shown.TryGetValue(role.Id, out bool chosen) ? chosen ? RoleShown.Always : RoleShown.Never : RoleShown.Auto;
        var saved = await Handle(new SaveRoleCommand(command.GuildId, command.AdminId, role.Id, role.Name, role.Color, role.Hoisted, role.Mentionable, ServerRights.Keys(rights), shown, set,
            book.Notes.Looks.GetValueOrDefault(role.Id)), cancellationToken);
        return saved.IsSuccess ? Result.Success() : Result.Failure(saved.Error);
    }

    public async Task<Result> Handle(RaiseLabelCommand command, CancellationToken cancellationToken)
    {
        var (book, role, error) = await FindAsync(command.GuildId, command.AdminId, command.RoleId, cancellationToken);
        if (error is not null || book is null || role is null || role.Id == command.GuildId || !book.Label(role))
            return Result.Failure(error ?? Invalid);
        if (book.Above(role, command.AdminId) is not { } upper)
            return Result.Success();
        return await ChangeAsync(async () =>
        {
            await discord.MoveBelowAsync(command.GuildId, command.AdminId, role.Id, upper.Id, cancellationToken);
            return Result.Success();
        }, Result.Failure);
    }

    public async Task<Result<RoleOrderCheck>> Handle(CheckRoleOrderQuery query, CancellationToken cancellationToken)
    {
        if (await books.OpenAsync(query.GuildId, false, cancellationToken) is not { } book)
            return Result.Failure<RoleOrderCheck>(Unavailable);
        return Misplaced(book, query.AdminId, query.Before, query.Order) is { } error ? Result.Failure<RoleOrderCheck>(error) : RoleOrder.Check(book, query.Order);
    }

    public async Task<Result> Handle(SetRoleOrderCommand command, CancellationToken cancellationToken)
    {
        var (guildId, adminId, before, order) = command;
        if (await books.OpenAsync(guildId, true, cancellationToken) is not { } book)
            return Result.Failure(Unavailable);
        if (Misplaced(book, adminId, before, order) is { } error)
            return Result.Failure(error);
        if (before.SequenceEqual(order))
            return Result.Success();
        var check = RoleOrder.Check(book, order);
        if (check.Under is { } under)
            return Result.Failure(new ErrorDescriptor("Roles.OrderUnsure", "Roles_OrderUnsure") { Arguments = [NameOf(under)] });
        if (!check.Allowed)
            return Result.Failure(new ErrorDescriptor("Roles.OrderRights", "Roles_OrderRights") { Arguments = [NameOf(check.Clashes[0].Higher), NameOf(check.Clashes[0].Lower)] });
        return await ChangeAsync(async () => await discord.ReorderAsync(guildId, adminId, before, order, cancellationToken) is not { } now ? Result.Failure(Stale)
            : now.SequenceEqual(order) ? Result.Success() : Result.Failure(OtherOrder), Result.Failure);

        string NameOf(ulong id) => book.Role(id)?.Name ?? "";
    }

    /// <summary>What is wrong with an order apart from people's rights: it comes from an old list, or moves a role that must stay.</summary>
    private static ErrorDescriptor? Misplaced(RoleBook book, ulong adminId, IReadOnlyList<ulong> before, IReadOnlyList<ulong> order)
    {
        var roles = book.Census.Roles.Where(role => role.Id != book.Census.GuildId).ToArray();
        if (!roles.Select(role => role.Id).SequenceEqual(before))
            return Stale;
        if (order.Count != roles.Length || !order.ToHashSet().SetEquals(before))
            return Invalid;
        // The locked ones are the highest, so each must be exactly where it was.
        return roles.Where((role, index) => order[index] != role.Id).Select(role => book.Lock(role, adminId)).FirstOrDefault(held => held is not null) is { } reason
            ? new ErrorDescriptor("Roles." + reason, "Roles_Block" + reason) : null;
    }

    public async Task<Result<IReadOnlyDictionary<ulong, string>>> Handle(GetRoleLooksQuery query, CancellationToken cancellationToken) =>
        Result.Success<IReadOnlyDictionary<ulong, string>>(await books.OpenAsync(query.GuildId, false, cancellationToken) is { } book
            ? book.Census.Roles.Select(role => (role.Id, Look: book.Look(role))).Where(item => item.Look is not null).ToDictionary(item => item.Id, item => item.Look!) : new Dictionary<ulong, string>());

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
                // One that HappyMix made is only for those it was made for.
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
