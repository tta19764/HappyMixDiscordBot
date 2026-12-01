using Discord;
using Discord.Interactions;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Utility;
using HappyMix.Bot.Services;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Bot.Interactions;

/// <summary>The CS2 utility library: add a lineup video, find lineups, and scan map channels for old links.</summary>
[Group("utility", "CS2 utility lineups: add, find and scan videos.")]
[RequireContext(ContextType.Guild)]
public sealed class UtilityModule(UtilityLibrary library, IUtilityStore store) : InteractionModuleBase<SocketInteractionContext>
{
    public enum Side { T, CT }

    public enum Grenade
    {
        Smoke,
        Flash,
        [ChoiceDisplay("Molotov / Incendiary")] Molotov,
        [ChoiceDisplay("HE grenade")] Grenade,
        Decoy
    }

    [SlashCommand("add", "Add a lineup video (TikTok or Instagram link).")]
    public async Task AddAsync([Summary(description: "The TikTok or Instagram link.")] string link,
        [Summary(description: "The side the lineup is for.")] Side side,
        [Summary(description: "The grenade.")] Grenade grenade,
        [Summary(description: "Where it lands. Pick one or type a new name."), Autocomplete<UtilityPositionAutocomplete>] string landing,
        [Summary(description: "The map. Not needed in a map channel."), Autocomplete<UtilityMapAutocomplete>] string? map = null,
        [Summary("from", "Where it's thrown from (optional). Pick one or type a new name."), Autocomplete<UtilityPositionAutocomplete>] string? throwFrom = null)
    {
        await DeferAsync(ephemeral: true);
        map ??= await library.MapForChannelAsync(Context.Guild.Id, Context.Channel.Id, CancellationToken.None);
        if (map is null)
        {
            await FollowupAsync("Pick a map, or use this command in a map channel.", ephemeral: true);
            return;
        }
        var (outcome, clip) = await library.AddAsync(Context.Guild.Id, Context.User.Id, link, map, (UtilitySide)side, (UtilityKind)grenade, landing,
            throwFrom, CancellationToken.None);
        string reply = outcome switch
        {
            AddOutcome.Added => $"Added: **{UtilityMaps.NameOf(clip!.Map)}** · {side} · {Label(clip.Kind)} → **{Format.Sanitize(clip.Landing!)}**"
                + (clip.ThrowFrom is { } from ? $" (from {Format.Sanitize(from)})" : ""),
            AddOutcome.Duplicate => "This video is already in the library.",
            AddOutcome.Dead => "That video isn't available anymore, so it wasn't added.",
            AddOutcome.NotAVideo => "That isn't a TikTok or Instagram video link.",
            _ => "Fill in the map, side, grenade and landing position."
        };
        await FollowupAsync(reply, allowedMentions: AllowedMentions.None, ephemeral: true);
    }

    [SlashCommand("find", "Find lineup videos for a map.")]
    public async Task FindAsync(Side? side = null, Grenade? grenade = null,
        [Summary(description: "Where it lands."), Autocomplete<UtilityPositionAutocomplete>] string? landing = null,
        [Summary(description: "The map. Not needed in a map channel."), Autocomplete<UtilityMapAutocomplete>] string? map = null)
    {
        await DeferAsync(ephemeral: true);
        map ??= await library.MapForChannelAsync(Context.Guild.Id, Context.Channel.Id, CancellationToken.None);
        if (map is null)
        {
            await FollowupAsync("Pick a map, or use this command in a map channel.", ephemeral: true);
            return;
        }
        string mapId = UtilityMaps.IdFor(map);
        var found = (await store.ListAsync(Context.Guild.Id, CancellationToken.None))
            .Where(clip => clip.Sorted && clip.Map == mapId && (side is null || clip.Side == (UtilitySide)side)
                && (grenade is null || clip.Kind == (UtilityKind)grenade)
                && (landing is null || clip.Landing!.Contains(landing.Trim(), StringComparison.OrdinalIgnoreCase)))
            .OrderBy(clip => clip.Landing, StringComparer.OrdinalIgnoreCase).Take(15).ToArray();
        string reply = found.Length == 0 ? "No lineups found."
            : string.Join("\n", found.Select(clip => $"{clip.Side} · {Label(clip.Kind)} → **{Format.Sanitize(clip.Landing!)}**"
                + (clip.ThrowFrom is { } from ? $" (from {Format.Sanitize(from)})" : "") + $" · <{clip.Url}>"));
        await FollowupAsync(reply, allowedMentions: AllowedMentions.None, ephemeral: true);
    }

    [SlashCommand("scan", "Admins: read the map channels and add their working video links.")]
    public async Task ScanAsync()
    {
        if (Context.User is not SocketGuildUser { GuildPermissions.Administrator: true })
        {
            await RespondAsync("Only server admins can scan channels.", ephemeral: true);
            return;
        }
        await DeferAsync(ephemeral: true);
        bool started = await library.StartScanAsync(Context.Guild.Id, Context.User.Id, CancellationToken.None);
        await FollowupAsync(started
            ? "Scanning started. Dead links are skipped; the found videos wait on the dashboard's CS2 Utility page for their side, grenade and landing."
            : "No map channels are set yet (dashboard: CS2 → Utility → Map channels), or a scan is already running.", ephemeral: true);
    }

    internal static string Label(UtilityKind? kind) => kind switch
    {
        UtilityKind.Molotov => "Molotov",
        UtilityKind.Grenade => "HE",
        { } value => value.ToString(),
        null => "?"
    };
}

/// <summary>Map names: the known CS2 maps and any map the server's library already has.</summary>
public sealed class UtilityMapAutocomplete : AutocompleteHandler
{
    public override async Task<AutocompletionResult> GenerateSuggestionsAsync(IInteractionContext context,
        IAutocompleteInteraction autocompleteInteraction, IParameterInfo parameter, IServiceProvider services)
    {
        if (context.Guild is null)
            return AutocompletionResult.FromSuccess();
        string query = autocompleteInteraction.Data.Current.Value as string ?? "";
        var clips = await services.GetRequiredService<IUtilityStore>().ListAsync(context.Guild.Id, CancellationToken.None);
        var maps = UtilityMaps.Known.Select(map => map.Id).Concat(clips.Select(clip => clip.Map)).Distinct()
            .Select(id => (Id: id, Name: UtilityMaps.NameOf(id)))
            .Where(map => map.Name.Contains(query, StringComparison.OrdinalIgnoreCase) || map.Id.Contains(query, StringComparison.OrdinalIgnoreCase));
        return AutocompletionResult.FromSuccess(maps.Take(25).Select(map => new AutocompleteResult(map.Name, map.Id)));
    }
}

/// <summary>
/// Position names for the map already chosen in the command: built-in callouts plus the server's own. What the user
/// typed is offered too, so a new name can be added straight from the list.
/// </summary>
public sealed class UtilityPositionAutocomplete : AutocompleteHandler
{
    public override async Task<AutocompletionResult> GenerateSuggestionsAsync(IInteractionContext context,
        IAutocompleteInteraction autocompleteInteraction, IParameterInfo parameter, IServiceProvider services)
    {
        if (context.Guild is null)
            return AutocompletionResult.FromSuccess();
        string query = (autocompleteInteraction.Data.Current.Value as string ?? "").Trim();
        string map = UtilityMaps.IdFor(autocompleteInteraction.Data.Options.FirstOrDefault(option => option.Name == "map")?.Value as string ?? "");
        var saved = await services.GetRequiredService<IUtilityStore>().PositionsAsync(context.Guild.Id, CancellationToken.None);
        string language = (autocompleteInteraction.UserLocale ?? "en")[..2];
        var results = UtilityMaps.Positions(map, saved).Where(position => position.Matches(query)).Take(24)
            .Select(position => new AutocompleteResult(position.DisplayName(language) == position.Name ? position.Name
                : $"{position.DisplayName(language)} ({position.Name})", position.Name)).ToList();
        if (UtilityMaps.CleanPosition(query) is { } typed && !results.Any(result => typed.Equals(result.Value as string, StringComparison.OrdinalIgnoreCase)))
            results.Insert(0, new AutocompleteResult(typed, typed));
        return AutocompletionResult.FromSuccess(results.Take(25));
    }
}
