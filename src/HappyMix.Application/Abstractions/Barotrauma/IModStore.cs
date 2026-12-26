namespace HappyMix.Application.Abstractions.Barotrauma;

/// <summary>A list of mods: the server's, or a group's.</summary>
public readonly record struct ModListKey(ulong GuildId, Guid? GroupId);

/// <summary>What Steam says about a mod in the Workshop.</summary>
/// <param name="About">The beginning of the author's description, without its markup.</param>
/// <param name="AuthorId">The author's Steam id.</param>
/// <param name="Author">Their name; null while Steam doesn't tell it (that takes a key).</param>
/// <param name="Needs">Other mods it asks for; empty without a key.</param>
/// <param name="Gone">Steam no longer has it, so nobody new can get it.</param>
public sealed record WorkshopMod(string Id, string Title, string About, string? Picture, long Size, DateTimeOffset UpdatedAt, string? AuthorId, string? Author,
    IReadOnlyList<string> Tags, IReadOnlyList<string> Needs, bool Gone);

public sealed record ListedMod(string ModId, ulong AddedBy, DateTimeOffset AddedAt);

public sealed record ModOpinion(string ModId, ulong UserId, bool For);

public sealed record ModOwner(string ModId, ulong UserId);

public sealed record ModNote(Guid Id, string ModId, ulong UserId, string Text, DateTimeOffset At);

/// <summary>A Steam collection that should hold the same mods.</summary>
public sealed record WorkshopPack(string Id, IReadOnlyList<string> Mods, DateTimeOffset CheckedAt);

public interface IModStore
{
    /// <summary>In load order: the first one wins when two change the same thing.</summary>
    Task<IReadOnlyList<ListedMod>> ListAsync(ModListKey list, CancellationToken cancellationToken = default);

    /// <summary>How many mods each of the server's lists has.</summary>
    Task<IReadOnlyDictionary<ModListKey, int>> CountsAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Puts them at the end. Those that are in it already stay where they are.</summary>
    Task AddAsync(ModListKey list, IReadOnlyList<ListedMod> mods, CancellationToken cancellationToken = default);

    Task RemoveAsync(ModListKey list, string modId, CancellationToken cancellationToken = default);
    Task OrderAsync(ModListKey list, IReadOnlyList<string> modIds, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ModOpinion>> OpinionsAsync(ModListKey list, CancellationToken cancellationToken = default);

    /// <param name="likes">Null takes the vote back.</param>
    Task VoteAsync(ModListKey list, string modId, ulong userId, bool? likes, CancellationToken cancellationToken = default);

    /// <summary>Who has which mods on their computer, whatever list they are in.</summary>
    Task<IReadOnlyList<ModOwner>> OwnersAsync(ulong guildId, CancellationToken cancellationToken = default);

    Task SetOwnedAsync(ulong guildId, ulong userId, IReadOnlyCollection<string> have, IReadOnlyCollection<string> haveNot, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ModNote>> NotesAsync(ModListKey list, CancellationToken cancellationToken = default);
    Task AddNoteAsync(ModListKey list, ModNote note, CancellationToken cancellationToken = default);
    Task RemoveNoteAsync(ModListKey list, Guid noteId, CancellationToken cancellationToken = default);
    Task<WorkshopPack?> CollectionAsync(ModListKey list, CancellationToken cancellationToken = default);
    Task SetCollectionAsync(ModListKey list, WorkshopPack? collection, CancellationToken cancellationToken = default);

    /// <summary>What Steam said last, with when that was.</summary>
    Task<IReadOnlyDictionary<string, (WorkshopMod Mod, DateTimeOffset At)>> KnownAsync(IReadOnlyCollection<string> modIds, CancellationToken cancellationToken = default);

    Task LearnAsync(IReadOnlyList<WorkshopMod> mods, DateTimeOffset at, CancellationToken cancellationToken = default);
}

/// <summary>Barotrauma's part of the Steam Workshop.</summary>
public interface IWorkshop
{
    /// <summary>Those of them that are mods of the game; what Steam doesn't have comes back as gone. Null when Steam doesn't answer.</summary>
    Task<IReadOnlyList<WorkshopMod>?> ModsAsync(IReadOnlyCollection<string> ids, CancellationToken cancellationToken);

    /// <summary>What is in those of them that are collections. Null when Steam doesn't answer.</summary>
    Task<IReadOnlyDictionary<string, IReadOnlyList<string>>?> CollectionsAsync(IReadOnlyCollection<string> ids, CancellationToken cancellationToken);
}
