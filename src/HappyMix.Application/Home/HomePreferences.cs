using System.Text.Json;
using System.Text.RegularExpressions;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Home;

/// <summary>The blocks of the Home page in their built-in order, and the parts of a block that can be hidden alone.</summary>
public static class HomeBlocks
{
    public static readonly IReadOnlyList<string> All = ["yours", "needs", "happening", "next", "groups", "week", "voice", "soundpad", "free", "clips"];

    /// <summary>Tiles of the "yours" strip. They keep their order; a member can hide the ones they don't need.</summary>
    public static readonly IReadOnlyList<string> Items = ["yours:coins", "yours:items", "yours:dota", "yours:cs2", "yours:lol"];

    internal static bool CanHide(string key) => All.Contains(key) || Items.Contains(key);
}

/// <summary>
/// The order of the Home blocks, the hidden blocks and items, and whether the sliders move on their own.
/// <see cref="Source"/> says whose choice it is.
/// </summary>
public sealed record HomeLayout(IReadOnlyList<string> Order, IReadOnlyList<string> Hidden, bool SlidersMove, HomeLayoutSource Source);

public enum HomeLayoutSource { BuiltIn, Server, Member }

/// <summary>The member's Home layout, else the server's default, else the built-in one.</summary>
public sealed record GetHomeLayoutQuery(ulong GuildId, ulong UserId) : IQuery<HomeLayout>;

/// <summary>
/// Saves the member's own layout, or the server's default when <paramref name="ForServer"/> is set (the caller checks that
/// they are an administrator). Null <paramref name="Order"/> goes back to the default.
/// </summary>
public sealed record SaveHomeLayoutCommand(ulong GuildId, ulong UserId, IReadOnlyList<string>? Order, IReadOnlyList<string>? Hidden, bool SlidersMove,
    bool ForServer)
    : ICommand<HomeLayout>;

/// <summary>A page a member keeps in the menu. <see cref="Path"/> is an address on this site.</summary>
public sealed record PinnedPage(string Path, string Label);

public sealed record GetPinnedPagesQuery(ulong GuildId, ulong UserId) : IQuery<IReadOnlyList<PinnedPage>>;

public sealed record SavePinnedPagesCommand(ulong GuildId, ulong UserId, IReadOnlyList<PinnedPage> Pages) : ICommand<IReadOnlyList<PinnedPage>>;

/// <summary>The pages between Home and More in the bar at the bottom of a phone, as "groups" or "me/accounts"; empty for the usual ones.</summary>
public sealed record GetBarQuery(ulong GuildId, ulong UserId) : IQuery<IReadOnlyList<string>>;

public sealed record SaveBarCommand(ulong GuildId, ulong UserId, IReadOnlyList<string> Pages) : ICommand<IReadOnlyList<string>>;

internal sealed partial class HomePreferenceHandlers(IDashboardPreferenceStore store) :
    IQueryHandler<GetHomeLayoutQuery, HomeLayout>, ICommandHandler<SaveHomeLayoutCommand, HomeLayout>,
    IQueryHandler<GetPinnedPagesQuery, IReadOnlyList<PinnedPage>>, ICommandHandler<SavePinnedPagesCommand, IReadOnlyList<PinnedPage>>,
    IQueryHandler<GetBarQuery, IReadOnlyList<string>>, ICommandHandler<SaveBarCommand, IReadOnlyList<string>>
{
    internal const string LayoutKey = "home-layout", PinsKey = "pins", BarKey = "phone-bar";
    internal const int MaxPins = 8, MaxBar = 4, MaxPath = 200, MaxLabel = 60;

    private sealed record SavedLayout(string[] Order, string[] Hidden, bool SlidersMove = true);

    public async Task<Result<HomeLayout>> Handle(GetHomeLayoutQuery query, CancellationToken cancellationToken) =>
        await LoadAsync(query.GuildId, query.UserId, cancellationToken);

    public async Task<Result<HomeLayout>> Handle(SaveHomeLayoutCommand command, CancellationToken cancellationToken)
    {
        string? json = null;
        if (command.Order is { } order)
        {
            var hidden = command.Hidden ?? [];
            if (order.Any(block => !HomeBlocks.All.Contains(block)) || !hidden.All(HomeBlocks.CanHide))
                return Result.Failure<HomeLayout>(new ErrorDescriptor("Home.Block", "Home_UnknownBlock"));
            json = JsonSerializer.Serialize(new SavedLayout(Complete(order), hidden.Distinct().ToArray(), command.SlidersMove));
        }
        await store.SaveAsync(command.GuildId, command.ForServer ? IDashboardPreferenceStore.ServerDefault : command.UserId, LayoutKey, json, cancellationToken);
        return await LoadAsync(command.GuildId, command.UserId, cancellationToken);
    }

    public async Task<Result<IReadOnlyList<PinnedPage>>> Handle(GetPinnedPagesQuery query, CancellationToken cancellationToken) =>
        Result.Success<IReadOnlyList<PinnedPage>>(Read<PinnedPage[]>(await store.GetAsync(query.GuildId, query.UserId, PinsKey, cancellationToken)) ?? []);

    public async Task<Result<IReadOnlyList<PinnedPage>>> Handle(SavePinnedPagesCommand command, CancellationToken cancellationToken)
    {
        var pages = command.Pages.Select(page => new PinnedPage(page.Path.Trim(), page.Label.Trim())).DistinctBy(page => page.Path).ToArray();
        if (pages.Length > MaxPins)
            return Result.Failure<IReadOnlyList<PinnedPage>>(new ErrorDescriptor("Pins.TooMany", "Pins_TooMany"));
        if (pages.Any(page => !IsLocal(page.Path) || page.Label.Length is 0 or > MaxLabel))
            return Result.Failure<IReadOnlyList<PinnedPage>>(new ErrorDescriptor("Pins.Invalid", "Pins_Invalid"));
        await store.SaveAsync(command.GuildId, command.UserId, PinsKey, pages.Length == 0 ? null : JsonSerializer.Serialize(pages), cancellationToken);
        return Result.Success<IReadOnlyList<PinnedPage>>(pages);
    }

    public async Task<Result<IReadOnlyList<string>>> Handle(GetBarQuery query, CancellationToken cancellationToken) =>
        Result.Success<IReadOnlyList<string>>(Read<string[]>(await store.GetAsync(query.GuildId, query.UserId, BarKey, cancellationToken)) ?? []);

    public async Task<Result<IReadOnlyList<string>>> Handle(SaveBarCommand command, CancellationToken cancellationToken)
    {
        var pages = command.Pages.Distinct().ToArray();
        if (pages.Length > MaxBar || !pages.All(page => BarPage().IsMatch(page)))
            return Result.Failure<IReadOnlyList<string>>(new ErrorDescriptor("Bar.Invalid", "Bar_Invalid"));
        await store.SaveAsync(command.GuildId, command.UserId, BarKey, pages.Length == 0 ? null : JsonSerializer.Serialize(pages), cancellationToken);
        return Result.Success<IReadOnlyList<string>>(pages);
    }

    [GeneratedRegex(@"^[a-z-]{1,30}(/[a-z-]{1,30})?\z")]
    private static partial Regex BarPage();

    /// <summary>Only addresses on this site: a pin must never lead somewhere else.</summary>
    private static bool IsLocal(string path) => path.Length is > 1 and <= MaxPath && path[0] == '/' && path[1] is not ('/' or '\\') && !path.Any(char.IsControl);

    private async Task<HomeLayout> LoadAsync(ulong guildId, ulong userId, CancellationToken cancellationToken)
    {
        if (Read<SavedLayout>(await store.GetAsync(guildId, userId, LayoutKey, cancellationToken)) is { } mine)
            return Layout(mine, HomeLayoutSource.Member);
        return Read<SavedLayout>(await store.GetAsync(guildId, IDashboardPreferenceStore.ServerDefault, LayoutKey, cancellationToken)) is { } server
            ? Layout(server, HomeLayoutSource.Server) : new HomeLayout(HomeBlocks.All, [], true, HomeLayoutSource.BuiltIn);
    }

    private static HomeLayout Layout(SavedLayout saved, HomeLayoutSource source) =>
        new(Complete(saved.Order), saved.Hidden.Where(HomeBlocks.CanHide).ToArray(), saved.SlidersMove, source);

    /// <summary>Known blocks only; ones missing from a saved order (added in a later version) go to the end.</summary>
    private static string[] Complete(IEnumerable<string> order)
    {
        var known = order.Where(block => HomeBlocks.All.Contains(block)).Distinct().ToArray();
        return [.. known, .. HomeBlocks.All.Except(known)];
    }

    private static T? Read<T>(string? json) where T : class
    {
        try { return json is null ? null : JsonSerializer.Deserialize<T>(json); }
        catch (JsonException) { return null; }
    }
}
