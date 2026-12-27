using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Application.Groups;
using HappyMix.Application.Guilds;
using HappyMix.Application.Live;
using HappyMix.Application.Players;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;

namespace HappyMix.Api.Controllers;

/// <param name="AppId">The game's number on Steam.</param>
/// <param name="Source">steam, igdb, or nothing for a name typed by hand.</param>
/// <param name="FromSteam">Imported from the person's Steam library.</param>
public sealed record MyGame(string Key, string Name, string? Source, string? AppId, string? Url, string? ImageUrl, GamePreference Preference, bool FromSteam, int? PlayedMinutes,
    int? RecentMinutes);

/// <param name="CanImport">The bot can read Steam libraries.</param>
public sealed record MyGameList(IReadOnlyList<MyGame> Games, bool SteamLinked, bool CanImport, DateTimeOffset? ImportedAt);

/// <param name="Source">With <paramref name="ExternalId"/>, a game picked from a search.</param>
/// <param name="Steam">The game's number on Steam, from a pasted link.</param>
public sealed record NewMyGame([MaxLength(200)] string Name, GamePreference Preference, [MaxLength(200)] string? Steam = null, [MaxLength(20)] string? Source = null,
    [MaxLength(20)] string? ExternalId = null);

public sealed record MyGameMark([MaxLength(200)] string Key, GamePreference Preference);

public sealed record MyGameKey([MaxLength(200)] string Key);

public sealed record PlayedGame(string Name, string? ImageUrl, long Seconds, bool OnSteam, bool OnDiscord, DateOnly LastDay);

public sealed record PlayingGame(string Name, string? ImageUrl, bool OnSteam, bool OnDiscord, DateTimeOffset Since);

public sealed record PlaySharing(bool Shares, bool UsesSteam, bool UsesDiscord);

/// <param name="ReadsStatuses">HappyMix may read Discord statuses.</param>
/// <param name="NotCounted">Games the person told HappyMix not to count.</param>
public sealed record MyPlay(PlaySharing Sharing, bool SteamVerified, bool ReadsStatuses, PlayingGame? Now, IReadOnlyList<PlayedGame> Week, IReadOnlyList<PlayedGame> AllTime,
    IReadOnlyList<string> NotCounted);

public sealed record PlayCounting([MaxLength(200)] string Game, bool Counts);

public sealed record MySteam(string Id, string Name, string? Label, string Url, string? AvatarUrl, bool IsMain, bool Verified, DateTimeOffset? ImportedAt);

public sealed record MyRiot(string Id, string Name, string Region, bool IsMain);

public sealed record RiotRegion(string Code, string Name);

/// <param name="Checked">Discord answered what is connected to the profile.</param>
/// <param name="SteamLinked">The Steam account on the Discord profile is already linked here.</param>
public sealed record MyDiscord(DateTimeOffset? SyncedAt, bool Checked, string? SteamName, bool SteamVerified, bool SteamLinked);

public sealed record MyGameAccounts(IReadOnlyList<MySteam> Steam, int SteamLimit, bool CanImport, IReadOnlyList<MyRiot> Riot, int RiotLimit, bool RiotEnabled,
    IReadOnlyList<RiotRegion> Regions, MyDiscord Discord);

public sealed record NewSteam([MaxLength(200)] string Profile);

public sealed record SteamLabel([MaxLength(100)] string? Label);

public sealed record NewRiot([MaxLength(100)] string RiotId, [MaxLength(10)] string Region);

public sealed record StatsAccountChoice(bool Shows);

/// <summary>The reader's own games: the list with marks, what they play, their game accounts and their stats.</summary>
[Route("api/v1/servers/{guildId}/me")]
[ServerMember]
[ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
public sealed class MyGamesController(ISender sender, IDashboardDiscord discord, IPlayerGameStore games, IUserProfileStore profiles, ISteamDirectory steam, GameArtwork artwork,
    IMemoryCache memory, TimeProvider clock) : ApiController
{
    private const int PlayedShown = 20;
    private static readonly TimeSpan UndoFor = TimeSpan.FromMinutes(5);

    [HttpGet("games", Name = "getMyGames")]
    public async Task<ActionResult<MyGameList>> Get(ulong guildId, CancellationToken cancellationToken)
    {
        var mine = (await sender.Send(new GetMyGamesQuery(UserId), cancellationToken)).Value;
        var pictures = await artwork.PicturesAsync(mine.Games.Where(game => AppId(game) is null).Select(game => game.Name), cancellationToken);
        return new MyGameList(mine.Games.Select(game => new MyGame(game.Key, game.Name, game.Provider, AppId(game), AppId(game) is { } app ? SteamApps.StoreUrl(app) : null,
                AppId(game) is { } id ? $"https://cdn.akamai.steamstatic.com/steam/apps/{id}/header.jpg" : pictures.GetValueOrDefault(GameArtwork.Key(game.Name)),
                game.Preference, game.FromSteam, game.PlaytimeMinutes, game.RecentMinutes)).ToArray(),
            mine.Accounts.Count > 0, mine.CanImport, mine.Accounts.Max(account => account.ImportedAt));
    }

    /// <summary>Adds a game, or changes the mark of one that is on the list already.</summary>
    [HttpPost("games", Name = "addMyGame")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Add(ulong guildId, NewMyGame input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new AddPlayerGameCommand(UserId, input.Name, input.Steam, input.Source, input.ExternalId, input.Preference), cancellationToken));

    [HttpPut("games/mark", Name = "markMyGame")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Mark(ulong guildId, MyGameMark input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetGamePreferenceCommand(UserId, input.Key, input.Preference), cancellationToken));

    [HttpPost("games/remove", Name = "removeMyGame")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Remove(ulong guildId, MyGameKey input, CancellationToken cancellationToken)
    {
        var game = (await games.ListAsync(UserId)).FirstOrDefault(game => game.Key == input.Key);
        var removed = await sender.Send(new RemovePlayerGameCommand(UserId, input.Key), cancellationToken);
        if (removed.IsSuccess && game is not null)
            memory.Set(Removed(input.Key), game, UndoFor);
        return Done(removed);
    }

    /// <summary>Undoes a removal of the last minutes, with the hours played.</summary>
    [HttpPost("games/restore", Name = "restoreMyGame")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Restore(ulong guildId, MyGameKey input, CancellationToken cancellationToken)
    {
        if (!memory.TryGetValue(Removed(input.Key), out PlayerGame? game) || game is null)
            return Refused(new ErrorDescriptor("Players.TooLate", "Players_TooLate"));
        await games.SaveAsync(game);
        memory.Remove(Removed(input.Key));
        return NoContent();
    }

    /// <summary>Reads the libraries of all linked Steam accounts.</summary>
    [HttpPost("games/import", Name = "importMyGames")]
    public async Task<ActionResult<SteamImport>> Import(ulong guildId, CancellationToken cancellationToken)
    {
        var imported = await sender.Send(new ImportSteamGamesCommand(UserId), cancellationToken);
        // Games now owned count as "Already have" in the groups' open buy votes.
        if (imported.IsSuccess)
            await discord.SyncBuyVotesAsync(UserId, cancellationToken);
        return Answer(imported);
    }

    [HttpGet("play", Name = "getMyPlay")]
    public async Task<ActionResult<MyPlay>> Play(ulong guildId, CancellationToken cancellationToken)
    {
        string zone = (await sender.Send(new GetGuildSettingsQuery(guildId), cancellationToken)).Value?.TimeZoneId ?? Host.DefaultTimeZone;
        var local = TimeZoneInfo.ConvertTime(clock.GetUtcNow(), LocalTimes.FindZone(zone) ?? TimeZoneInfo.Utc).DateTime;
        var play = (await sender.Send(new GetMyPlayingQuery(UserId, WeeklyDigests.WeekStart(local)), cancellationToken)).Value;
        PlayedGame[] Played(IEnumerable<HappyMix.Application.Abstractions.Activity.GamePlayed> list) => list.Take(PlayedShown).Select(game => new PlayedGame(game.Game, play.Picture(game.Game), game.Seconds,
            ((PlaySources)game.Sources).HasFlag(PlaySources.Steam), ((PlaySources)game.Sources).HasFlag(PlaySources.Discord), game.LastDay)).ToArray();
        return new MyPlay(new PlaySharing(play.Settings.Share, play.Settings.UseSteam, play.Settings.UseDiscord), play.SteamLinked, (await discord.StatusesAsync(guildId, cancellationToken)).Read,
            play is { Settings.Share: true, Now: { } now }
                ? new PlayingGame(now.Game, play.Picture(now.Game), now.Sources.HasFlag(PlaySources.Steam), now.Sources.HasFlag(PlaySources.Discord), now.Started) : null,
            Played(play.Week), Played(play.AllTime), play.Settings.HiddenGames);
    }

    [HttpPut("play", Name = "saveMyPlay")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SavePlay(ulong guildId, PlaySharing input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetPlaySettingsCommand(UserId, input.Shares, input.UsesSteam, input.UsesDiscord), cancellationToken));

    /// <summary>Stops counting a game, which deletes its time, or counts it again.</summary>
    [HttpPut("play/games", Name = "countMyPlay")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Count(ulong guildId, PlayCounting input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new HidePlayedGameCommand(UserId, input.Game, !input.Counts), cancellationToken));

    [HttpGet("game-accounts", Name = "getMyGameAccounts")]
    public async Task<ActionResult<MyGameAccounts>> Accounts(ulong guildId, CancellationToken cancellationToken)
    {
        var linked = await games.ListSteamAsync(UserId);
        var personas = linked.Count == 0 ? new Dictionary<string, SteamPersona>() : await steam.GetPersonasAsync(linked.Select(account => account.SteamId).ToArray(), cancellationToken);
        var stats = (await sender.Send(new GetMyStatsQuery(UserId), cancellationToken)).Value;
        var profile = await profiles.GetAsync(UserId);
        return new MyGameAccounts(linked.Select(account => new MySteam(account.SteamId, personas.GetValueOrDefault(account.SteamId)?.Name ?? account.Label ?? account.SteamId, account.Label,
                account.ProfileUrl, personas.GetValueOrDefault(account.SteamId)?.AvatarUrl, account.IsMain, account.Verified, account.ImportedAt)).ToArray(), SteamAccounts.Max, steam.CanImport,
            stats.Riot.Select(item => new MyRiot(item.Account.Puuid, item.Account.RiotId, LolStats.Region(item.Account.Region)?.Name ?? item.Account.Region, item.Account.IsMain)).ToArray(),
            LolStats.MaxAccounts, stats.RiotEnabled, LolStats.Regions.Select(region => new RiotRegion(region.Code, region.Name)).ToArray(),
            new MyDiscord(profile?.SyncedAt, profile?.ConnectionsChecked == true, profile?.Steam is { } found ? (found.Name.Length > 0 ? found.Name : found.SteamId) : null,
                profile?.Steam?.Verified == true, linked.Any(account => account.SteamId == profile?.Steam?.SteamId)));
    }

    /// <summary>Links a Steam account by its profile's address, next to those linked already.</summary>
    [HttpPost("game-accounts/steam", Name = "linkMySteam")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> LinkSteam(ulong guildId, NewSteam input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new LinkSteamCommand(UserId, input.Profile, true), cancellationToken));

    /// <summary>Links the Steam account that is connected to the person's Discord profile.</summary>
    [HttpPost("game-accounts/steam/from-discord", Name = "linkMyDiscordSteam")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> LinkDiscordSteam(ulong guildId, CancellationToken cancellationToken) =>
        (await profiles.GetAsync(UserId))?.Steam is { } connected
            ? Done(await sender.Send(new LinkDiscordSteamCommand(UserId, connected.SteamId, connected.Verified, true), cancellationToken))
            : Refused(new ErrorDescriptor("Players.NoDiscordSteam", "Your Discord profile has no Steam connection."));

    [HttpPut("game-accounts/steam/{steamId}/main", Name = "setMyMainSteam")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> MainSteam(ulong guildId, [MaxLength(20)] string steamId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetMainSteamCommand(UserId, steamId), cancellationToken));

    [HttpPut("game-accounts/steam/{steamId}/label", Name = "nameMySteam")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> NameSteam(ulong guildId, [MaxLength(20)] string steamId, SteamLabel input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetSteamLabelCommand(UserId, steamId, input.Label), cancellationToken));

    /// <summary>Unlinks one account. With the last one the games imported from Steam go too.</summary>
    [HttpDelete("game-accounts/steam/{steamId}", Name = "unlinkMySteam")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> UnlinkSteam(ulong guildId, [MaxLength(20)] string steamId, CancellationToken cancellationToken) =>
        // Without this check an unknown number would unlink everything.
        (await games.ListSteamAsync(UserId)).Any(account => account.SteamId == steamId)
            ? Done(await sender.Send(new UnlinkSteamCommand(UserId, steamId), cancellationToken))
            : Refused(new ErrorDescriptor("Players.SteamNotLinked", "Link your Steam account first."));

    [HttpPost("game-accounts/riot", Name = "linkMyRiot")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> LinkRiot(ulong guildId, NewRiot input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new LinkRiotCommand(UserId, input.RiotId, input.Region, guildId), cancellationToken));

    [HttpPut("game-accounts/riot/{riotId}/main", Name = "setMyMainRiot")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> MainRiot(ulong guildId, [MaxLength(100)] string riotId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetMainRiotCommand(UserId, riotId), cancellationToken));

    [HttpDelete("game-accounts/riot/{riotId}", Name = "unlinkMyRiot")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> UnlinkRiot(ulong guildId, [MaxLength(100)] string riotId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new UnlinkRiotCommand(UserId, riotId), cancellationToken));

    [HttpGet("stats", Name = "getMyStats")]
    public async Task<ActionResult<MyStatsPages>> Stats(ulong guildId, [FromQuery, MaxLength(10)] string? season, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetMyStatsPagesQuery(UserId, season), cancellationToken));

    /// <summary>Shows or hides the stats of one Steam or Riot account while stats are shared.</summary>
    [HttpPut("stats/accounts/{accountId}", Name = "showMyStatsAccount")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> ShowAccount(ulong guildId, [MaxLength(100)] string accountId, StatsAccountChoice input, CancellationToken cancellationToken)
    {
        var mine = (await sender.Send(new GetMyStatsQuery(UserId), cancellationToken)).Value;
        if (mine.Accounts.All(account => account.SteamId != accountId))
            return Done(await sender.Send(new SetRiotStatsCommand(UserId, accountId, input.Shows, guildId), cancellationToken));
        var shown = mine.Accounts.Where(account => account.SteamId == accountId ? input.Shows : account.Show).Select(account => account.SteamId).ToArray();
        return Done(await sender.Send(new SetStatsAccountsCommand(UserId, shown, guildId), cancellationToken));
    }

    /// <summary>Reads one's stats and matches again; they refresh hourly by themselves.</summary>
    [HttpPost("stats/refresh", Name = "readMyStatsAgain")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Refresh(ulong guildId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RefreshMyStatsCommand(UserId, guildId), cancellationToken));

    private (string, ulong, string) Removed(string key) => ("removed-game", UserId, key);

    private static string? AppId(PlayerGame game) => game.Provider == "steam" ? game.ExternalId : null;

    private IActionResult Done(Result result) => result.IsSuccess ? NoContent() : Refused(result.Error);
}
