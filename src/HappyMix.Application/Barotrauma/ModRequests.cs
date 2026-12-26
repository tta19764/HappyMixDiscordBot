using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Barotrauma;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Guilds;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Barotrauma;

/// <param name="GroupId">Null for the server's own list.</param>
public sealed record ModListChoice(Guid? GroupId, string? Name, int Count);

/// <param name="Title">Null when Steam hasn't told anything about it yet.</param>
/// <param name="Needs">Mods it asks for that aren't in the list.</param>
/// <param name="CanRemove">The reader added it, or looks after the list.</param>
public sealed record ModRow(string Id, string? Title, string? About, string? Picture, string? Author, string? AuthorId, long Size, DateTimeOffset? UpdatedAt, IReadOnlyList<string> Tags,
    IReadOnlyList<NeededMod> Needs, bool Gone, ulong AddedBy, IReadOnlyList<ulong> For, IReadOnlyList<ulong> Against, IReadOnlyList<ulong> Owners, IReadOnlyList<ModNoteRow> Notes, bool CanRemove);

public sealed record NeededMod(string Id, string? Title);

public sealed record ModNoteRow(Guid Id, ulong UserId, string Text, DateTimeOffset At, bool CanRemove);

/// <param name="Missing">Mods of the list the collection doesn't have.</param>
/// <param name="Extra">How many it has that the list doesn't.</param>
public sealed record CollectionRow(string Id, IReadOnlyList<string> Missing, IReadOnlyList<string> Extra);

/// <param name="Lists">The server's list and those of the reader's groups.</param>
/// <param name="Me">The reader: their main account when they have several.</param>
/// <param name="People">Whose mods count: the group's members, or the server's crew.</param>
public sealed record ModsPage(IReadOnlyList<ModListChoice> Lists, IReadOnlyList<ModRow> Mods, IReadOnlyList<ulong> People, CollectionRow? Collection, ulong Me, int MostMods);

/// <param name="Already">They were in the list before.</param>
/// <param name="Wrong">Not mods of Barotrauma, or gone from Steam.</param>
/// <param name="Left">There was no room for them.</param>
public sealed record ModsAdded(int Added, int Already, int Wrong, int Left);

public sealed record ModFile(string Name, string Content);

/// <param name="Actor">With the right to moderate they may also remove what others added.</param>
public sealed record GetModsQuery(GroupActor Actor, Guid? GroupId) : IQuery<ModsPage>;

public sealed record GetModFileQuery(GroupActor Actor, Guid? GroupId) : IQuery<ModFile>;

/// <param name="Text">Links to mods and collections, numbers, or a list saved by the game.</param>
public sealed record AddModsCommand(GroupActor Actor, Guid? GroupId, string Text) : ICommand<ModsAdded>;

public sealed record RemoveModCommand(GroupActor Actor, Guid? GroupId, string ModId) : ICommand;

public sealed record OrderModsCommand(GroupActor Actor, Guid? GroupId, IReadOnlyList<string> ModIds) : ICommand;

/// <param name="For">Null takes the vote back.</param>
public sealed record VoteModCommand(GroupActor Actor, Guid? GroupId, string ModId, bool? For) : ICommand;

public sealed record SetMyModsCommand(GroupActor Actor, IReadOnlyList<string> Have, IReadOnlyList<string> HaveNot) : ICommand;

public sealed record AddModNoteCommand(GroupActor Actor, Guid? GroupId, string ModId, string Text) : ICommand;

public sealed record RemoveModNoteCommand(GroupActor Actor, Guid? GroupId, Guid NoteId) : ICommand;

/// <param name="Link">Null forgets the collection.</param>
public sealed record SetModCollectionCommand(GroupActor Actor, Guid? GroupId, string? Link) : ICommand;

internal sealed class ModHandlers(IModStore store, IWorkshop workshop, ICrewStore crew, IGuildGroupStore groups, IAccountLinkStore accounts, IClock clock) :
    IQueryHandler<GetModsQuery, ModsPage>, IQueryHandler<GetModFileQuery, ModFile>, ICommandHandler<AddModsCommand, ModsAdded>, ICommandHandler<RemoveModCommand>,
    ICommandHandler<OrderModsCommand>, ICommandHandler<VoteModCommand>, ICommandHandler<SetMyModsCommand>, ICommandHandler<AddModNoteCommand>, ICommandHandler<RemoveModNoteCommand>,
    ICommandHandler<SetModCollectionCommand>
{
    /// <summary>What Steam said counts for so long; when it doesn't answer, the old answer stays and it is asked again next time.</summary>
    private static readonly TimeSpan Fresh = TimeSpan.FromHours(6), FreshCollection = TimeSpan.FromMinutes(10);

    private static readonly ErrorDescriptor NotYourGroup = new("Mods.Group", "Baro_ModsGroup"), Nothing = new("Mods.Nothing", "Baro_ModsNothing"), TooLong = new("Mods.TooLong", "Baro_ModsTooLong"),
        Silent = new("Mods.Steam", "Baro_ModsSteam"), NotYours = new("Mods.NotYours", "Baro_ModsNotYours"), Unknown = new("Mods.Unknown", "Baro_ModsUnknown"),
        WrongNote = new("Mods.Note", "Baro_ModsNote"), WrongCollection = new("Mods.Collection", "Baro_ModsCollection"), Changed = new("Mods.Changed", "Baro_ModsChanged");

    /// <summary>The list as the reader sees it.</summary>
    /// <param name="Manages">They may remove what others added.</param>
    private sealed record Scope(ModListKey Key, GuildGroup? Group, IReadOnlyList<GuildGroup> Mine, ulong Me, bool Manages, IReadOnlyList<ulong> Members);

    public async Task<Result<ModsPage>> Handle(GetModsQuery query, CancellationToken cancellationToken)
    {
        if (await OpenAsync(query.Actor, query.GroupId) is not { } scope)
            return Result.Failure<ModsPage>(NotYourGroup);
        var listed = await store.ListAsync(scope.Key, cancellationToken);
        var known = await KnownAsync(listed.Select(mod => mod.ModId).ToArray(), cancellationToken);
        string[] outside = known.Values.SelectMany(mod => mod.Needs).Except(listed.Select(mod => mod.ModId), StringComparer.Ordinal).ToArray();
        var needed = await KnownAsync(outside, cancellationToken);
        var opinions = (await store.OpinionsAsync(scope.Key, cancellationToken)).ToLookup(opinion => opinion.ModId);
        var allOwners = await store.OwnersAsync(scope.Key.GuildId, cancellationToken);
        var owners = allOwners.ToLookup(owner => owner.ModId, owner => owner.UserId);
        var notes = (await store.NotesAsync(scope.Key, cancellationToken)).ToLookup(note => note.ModId);
        var counts = await store.CountsAsync(scope.Key.GuildId, cancellationToken);
        var people = scope.Group is not null ? scope.Members : (await crew.MembersAsync(scope.Key.GuildId, cancellationToken)).Select(person => person.UserId)
            .Concat(listed.SelectMany(mod => owners[mod.ModId])).Append(scope.Me).Distinct().ToArray();
        return new ModsPage(
            [new ModListChoice(null, null, counts.GetValueOrDefault(new ModListKey(scope.Key.GuildId, null))),
                .. scope.Mine.Select(group => new ModListChoice(group.Id, group.Name, counts.GetValueOrDefault(new ModListKey(scope.Key.GuildId, group.Id))))],
            listed.Select(mod =>
            {
                var info = known.GetValueOrDefault(mod.ModId);
                return new ModRow(mod.ModId, info?.Title, info?.About, info?.Picture, info?.Author, info?.AuthorId, info?.Size ?? 0, info?.UpdatedAt, info?.Tags ?? [],
                    (info?.Needs ?? []).Where(outside.Contains).Select(id => new NeededMod(id, needed.GetValueOrDefault(id)?.Title)).ToArray(), info?.Gone ?? false, mod.AddedBy,
                    opinions[mod.ModId].Where(opinion => opinion.For).Select(opinion => opinion.UserId).ToArray(), opinions[mod.ModId].Where(opinion => !opinion.For).Select(opinion => opinion.UserId).ToArray(),
                    owners[mod.ModId].Where(people.Contains).ToArray(),
                    notes[mod.ModId].Select(note => new ModNoteRow(note.Id, note.UserId, note.Text, note.At, scope.Manages || note.UserId == scope.Me)).ToArray(), scope.Manages || mod.AddedBy == scope.Me);
            }).ToArray(), people, await CollectionAsync(scope.Key, listed, cancellationToken), scope.Me, ModRules.MostMods);
    }

    public async Task<Result<ModFile>> Handle(GetModFileQuery query, CancellationToken cancellationToken)
    {
        if (await OpenAsync(query.Actor, query.GroupId) is not { } scope)
            return Result.Failure<ModFile>(NotYourGroup);
        var listed = await store.ListAsync(scope.Key, cancellationToken);
        var known = await KnownAsync(listed.Select(mod => mod.ModId).ToArray(), cancellationToken);
        string name = scope.Group?.Name ?? "HappyMix";
        return new ModFile(ModRules.FileName(name), ModRules.File(name, listed.Select(mod => (mod.ModId, known.GetValueOrDefault(mod.ModId)?.Title ?? mod.ModId))));
    }

    public async Task<Result<ModsAdded>> Handle(AddModsCommand command, CancellationToken cancellationToken)
    {
        if (await OpenAsync(command.Actor, command.GroupId) is not { } scope)
            return Result.Failure<ModsAdded>(NotYourGroup);
        if (command.Text.Length > ModRules.MostText)
            return Result.Failure<ModsAdded>(TooLong);
        string[] ids = ModRules.Ids(command.Text).Take(ModRules.MostMods * 2).ToArray();
        if (ids.Length == 0)
            return Result.Failure<ModsAdded>(Nothing);
        var listed = await store.ListAsync(scope.Key, cancellationToken);
        if (await workshop.CollectionsAsync(ids, cancellationToken) is not { } collections)
            return Result.Failure<ModsAdded>(Silent);
        string[] wanted = ids.SelectMany(id => collections.TryGetValue(id, out var inside) ? inside : [id]).Distinct(StringComparer.Ordinal).ToArray();
        string[] fresh = wanted.Except(listed.Select(mod => mod.ModId), StringComparer.Ordinal).ToArray();
        WorkshopMod[] found = [];
        if (fresh.Length > 0)
        {
            if (await workshop.ModsAsync(fresh, cancellationToken) is not { } answer)
                return Result.Failure<ModsAdded>(Silent);
            var order = fresh.Select((id, index) => (id, index)).ToDictionary(item => item.id, item => item.index);
            found = answer.Where(mod => !mod.Gone && order.ContainsKey(mod.Id)).OrderBy(mod => order[mod.Id]).ToArray();
        }
        var added = found.Take(Math.Max(0, ModRules.MostMods - listed.Count)).ToArray();
        await store.LearnAsync(added, clock.UtcNow, cancellationToken);
        await store.AddAsync(scope.Key, added.Select(mod => new ListedMod(mod.Id, scope.Me, clock.UtcNow)).ToArray(), cancellationToken);
        return new ModsAdded(added.Length, wanted.Length - fresh.Length, fresh.Length - found.Length, found.Length - added.Length);
    }

    public async Task<Result> Handle(RemoveModCommand command, CancellationToken cancellationToken)
    {
        if (await OpenAsync(command.Actor, command.GroupId) is not { } scope)
            return Result.Failure(NotYourGroup);
        if ((await store.ListAsync(scope.Key, cancellationToken)).FirstOrDefault(mod => mod.ModId == command.ModId) is not { } mod)
            return Result.Success();
        if (!scope.Manages && mod.AddedBy != scope.Me)
            return Result.Failure(NotYours);
        await store.RemoveAsync(scope.Key, mod.ModId, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(OrderModsCommand command, CancellationToken cancellationToken)
    {
        if (await OpenAsync(command.Actor, command.GroupId) is not { } scope)
            return Result.Failure(NotYourGroup);
        // Somebody may have added or removed one since the reader saw the list.
        if (!(await store.ListAsync(scope.Key, cancellationToken)).Select(mod => mod.ModId).Order(StringComparer.Ordinal).SequenceEqual(command.ModIds.Order(StringComparer.Ordinal)))
            return Result.Failure(Changed);
        await store.OrderAsync(scope.Key, command.ModIds, cancellationToken);
        return Result.Success();
    }

    public Task<Result> Handle(VoteModCommand command, CancellationToken cancellationToken) => WithModAsync(command.Actor, command.GroupId, command.ModId,
        scope => store.VoteAsync(scope.Key, command.ModId, scope.Me, command.For, cancellationToken), cancellationToken);

    public async Task<Result> Handle(SetMyModsCommand command, CancellationToken cancellationToken)
    {
        if (command.Have.Count + command.HaveNot.Count > ModRules.MostMods * 5 || command.Have.Concat(command.HaveNot).Any(id => id.Length > 20 || !id.All(char.IsAsciiDigit)))
            return Result.Failure(Unknown);
        ulong me = (await accounts.LoadAsync(command.Actor.GuildId)).Member(command.Actor.UserId);
        await store.SetOwnedAsync(command.Actor.GuildId, me, command.Have, command.HaveNot, cancellationToken);
        return Result.Success();
    }

    public Task<Result> Handle(AddModNoteCommand command, CancellationToken cancellationToken) => command.Text.Trim() is not { Length: > 0 and <= ModRules.MostNote } text
        ? Task.FromResult(Result.Failure(WrongNote))
        : WithModAsync(command.Actor, command.GroupId, command.ModId,
            scope => store.AddNoteAsync(scope.Key, new ModNote(Guid.NewGuid(), command.ModId, scope.Me, text, clock.UtcNow), cancellationToken), cancellationToken);

    public async Task<Result> Handle(RemoveModNoteCommand command, CancellationToken cancellationToken)
    {
        if (await OpenAsync(command.Actor, command.GroupId) is not { } scope)
            return Result.Failure(NotYourGroup);
        if ((await store.NotesAsync(scope.Key, cancellationToken)).FirstOrDefault(note => note.Id == command.NoteId) is not { } note)
            return Result.Success();
        if (!scope.Manages && note.UserId != scope.Me)
            return Result.Failure(NotYours);
        await store.RemoveNoteAsync(scope.Key, note.Id, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(SetModCollectionCommand command, CancellationToken cancellationToken)
    {
        if (await OpenAsync(command.Actor, command.GroupId) is not { } scope)
            return Result.Failure(NotYourGroup);
        if (string.IsNullOrWhiteSpace(command.Link))
        {
            await store.SetCollectionAsync(scope.Key, null, cancellationToken);
            return Result.Success();
        }
        if (command.Link.Length > 300 || ModRules.Ids(command.Link) is not [var id, ..])
            return Result.Failure(WrongCollection);
        if (await workshop.CollectionsAsync([id], cancellationToken) is not { } answer)
            return Result.Failure(Silent);
        if (!answer.TryGetValue(id, out var inside))
            return Result.Failure(WrongCollection);
        await store.SetCollectionAsync(scope.Key, new WorkshopPack(id, inside, clock.UtcNow), cancellationToken);
        return Result.Success();
    }

    private async Task<Result> WithModAsync(GroupActor actor, Guid? groupId, string modId, Func<Scope, Task> change, CancellationToken cancellationToken)
    {
        if (await OpenAsync(actor, groupId) is not { } scope)
            return Result.Failure(NotYourGroup);
        if ((await store.ListAsync(scope.Key, cancellationToken)).All(mod => mod.ModId != modId))
            return Result.Failure(Unknown);
        await change(scope);
        return Result.Success();
    }

    private async Task<Scope?> OpenAsync(GroupActor actor, Guid? groupId)
    {
        var links = await accounts.LoadAsync(actor.GuildId);
        ulong me = links.Member(actor.UserId);
        ulong[] Members(GuildGroup group) => group.Members.Append(group.OrganizerId).Select(links.Member).Distinct().ToArray();
        var mine = (await groups.ListAsync(actor.GuildId)).Where(group => Members(group).Contains(me)).OrderBy(group => group.Name, StringComparer.CurrentCultureIgnoreCase).ToArray();
        if (groupId is not { } id)
            return new Scope(new ModListKey(actor.GuildId, null), null, mine, me, actor.CanModerate, []);
        return mine.FirstOrDefault(group => group.Id == id) is not { } group ? null
            : new Scope(new ModListKey(actor.GuildId, id), group, mine, me, actor.CanModerate || links.Member(group.OrganizerId) == me, Members(group));
    }

    /// <summary>What is known about them, asked anew when it is old.</summary>
    private async Task<IReadOnlyDictionary<string, WorkshopMod>> KnownAsync(string[] ids, CancellationToken cancellationToken)
    {
        if (ids.Length == 0)
            return new Dictionary<string, WorkshopMod>();
        var known = await store.KnownAsync(ids, cancellationToken);
        var mods = known.ToDictionary(pair => pair.Key, pair => pair.Value.Mod, StringComparer.Ordinal);
        var now = clock.UtcNow;
        string[] old = ids.Where(id => !known.TryGetValue(id, out var item) || now - item.At > Fresh).ToArray();
        if (old.Length == 0 || await workshop.ModsAsync(old, cancellationToken) is not { } answer)
            return mods;
        // What is gone keeps its name and picture, so people know what it was.
        var learned = answer.Select(mod => mod.Gone && mods.TryGetValue(mod.Id, out var before) ? before with { Gone = true }
            : mod with { Author = mod.Author ?? mods.GetValueOrDefault(mod.Id)?.Author }).ToArray();
        await store.LearnAsync(learned, now, cancellationToken);
        foreach (var mod in learned)
            mods[mod.Id] = mod;
        return mods;
    }

    private async Task<CollectionRow?> CollectionAsync(ModListKey list, IReadOnlyList<ListedMod> listed, CancellationToken cancellationToken)
    {
        if (await store.CollectionAsync(list, cancellationToken) is not { } collection)
            return null;
        var now = clock.UtcNow;
        // Someone is putting the last ones into it right now, so it is looked at more often than the mods.
        if (now - collection.CheckedAt > FreshCollection && await workshop.CollectionsAsync([collection.Id], cancellationToken) is { } answer)
        {
            collection = new WorkshopPack(collection.Id, answer.GetValueOrDefault(collection.Id) ?? [], now);
            await store.SetCollectionAsync(list, collection, cancellationToken);
        }
        string[] mine = listed.Select(mod => mod.ModId).ToArray();
        return new CollectionRow(collection.Id, mine.Except(collection.Mods, StringComparer.Ordinal).ToArray(), collection.Mods.Except(mine, StringComparer.Ordinal).ToArray());
    }
}
