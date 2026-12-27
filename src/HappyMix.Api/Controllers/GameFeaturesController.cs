using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Groups;
using HappyMix.Application.Phasmophobia;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="PickRate">Percent of matches with the hero in the role; null for a lane, where it isn't known.</param>
/// <param name="Score">What the win rate is at least, given the number of games; null for a lane.</param>
/// <param name="Stratz">Builds for the hero on STRATZ, and on Dota2ProTracker.</param>
public sealed record MetaHeroRow(int Id, string Name, string? ImageUrl, int Games, double WinRate, double? PickRate, double? Score, string Stratz, string ProTracker);

public sealed record MetaLane(DotaLane Lane, IReadOnlyList<MetaHeroRow> Heroes);

/// <summary>The strongest Dota 2 heroes: by role from STRATZ, or by lane from OpenDota when STRATZ isn't set up or doesn't answer.</summary>
/// <param name="ByRole">STRATZ is set up, so role, rank and patch can be chosen.</param>
/// <param name="Heroes">Every hero that fits, the best meta score first; null when only lanes are known.</param>
/// <param name="Failed">The newest numbers couldn't be read; older ones are shown when there are any.</param>
/// <param name="Reason">Why, for administrators.</param>
public sealed record DotaMetaPage(bool ByRole, MetaPatch Patch, int Position, MetaRank Rank, string? PatchName, DateTimeOffset? Since, DateTimeOffset? FetchedAt, long Matches,
    IReadOnlyList<MetaHeroRow>? Heroes, IReadOnlyList<MetaLane> Lanes, bool Failed, string? Reason);

/// <summary>Where, when and what of the meta is posted in Discord.</summary>
public sealed record MetaPosts(MetaSchedule Schedule, ulong? ChannelId, DayOfWeek Day, [Range(0, 23)] int Hour, int Count, MetaRank Rank, MetaPatch Patch, MetaSort Sort, double MinPickRate);

/// <param name="Counts">The choices for how many heroes of each role are posted.</param>
/// <param name="MinPickRates">The choices for the smallest pick rate, in percent.</param>
public sealed record MetaPostsPage(MetaPosts Posts, DateTimeOffset? LastPostedAt, bool ByRole, IReadOnlyList<TextChannel> Channels, IReadOnlyList<int> Counts, IReadOnlyList<double> MinPickRates);

/// <summary>Everything of a ghost and the evidence each contract can show.</summary>
public sealed record GhostEntry(Ghost Ghost, IReadOnlyList<EvidenceSets> Shown);

/// <param name="Count">How many evidence the contract gives.</param>
/// <param name="Forced">Whether evidence a ghost can't hide is always among them.</param>
/// <param name="Sets">Every set the contract can show for the ghost.</param>
public sealed record EvidenceSets(int Count, bool Forced, IReadOnlyList<IReadOnlyList<string>> Sets);

/// <param name="Item">mirror, musicbox, ouija, circle, tarot, voodoo or monkeypaw.</param>
/// <param name="Picture">Always empty; see <see cref="MapEntry"/>.</param>
public sealed record CursedPlace(string Item, string Place, string? Picture);

/// <summary>
/// The short facts of a map as apps installed before v0.3.11 read them; newer ones ask for the maps on their own. The
/// pictures stay empty: the wiki's image server doesn't let other pages show them.
/// </summary>
public sealed record MapEntry(string Id, string Name, string Size, int Floors, int Rooms, string? FuseBox, IReadOnlyList<string> Tips, string Source, string? Plan, IReadOnlyList<string> HidingRooms,
    IReadOnlyList<int> HidingOpen, IReadOnlyList<string> Hiding, IReadOnlyList<CursedPlace> Cursed, string? CursedPicture);

public sealed record PhasmoDifficulty(string Id, int Evidence);

public sealed record PhasmophobiaGuide(IReadOnlyList<string> Evidence, IReadOnlyList<PhasmoDifficulty> Difficulties, IReadOnlyList<GhostEntry> Ghosts, IReadOnlyList<Sighting> Sightings, IReadOnlyList<MapEntry> Maps);

/// <summary>Whether the built-in Phasmophobia data was looked at after the newest patch.</summary>
public sealed record PhasmoData(GamePatch? Patch, IReadOnlyList<DataCheckStatus> Checks);

/// <summary>The pages of Dota 2, Counter-Strike 2, League of Legends and Phasmophobia.</summary>
[Route("api/v1/servers/{guildId}/games")]
[ServerMember]
public sealed class GameFeaturesController(ISender sender, IDashboardDiscord discord, IGamePatches patches) : ApiController
{
    private static readonly bool[] Rules = [true, false];

    /// <summary>The cards, latest matches and best champions of everyone in the server who shares their stats.</summary>
    /// <param name="season">For CS2: a FACEIT season's number, or "all" for all time. Without it, this season once it has enough matches.</param>
    [HttpGet("stats/{game}", Name = "getServerStats")]
    public async Task<ActionResult<ServerStatsPage>> Stats(ulong guildId, StatsGame game, [FromQuery, MaxLength(10)] string? season, CancellationToken cancellationToken)
    {
        var people = await discord.PeopleAsync(guildId, cancellationToken);
        return Answer(await sender.Send(new GetServerStatsPageQuery(guildId, UserId, people.Values.Where(person => person is { InServer: true, IsBot: false }).Select(person => person.Id).Append(UserId).Distinct().ToArray(), game, season),
            cancellationToken));
    }

    /// <summary>Looks for ARAM players among the other people of a League of Legends match of someone who shares.</summary>
    [HttpPost("lol/matches/{matchId}/aram", Name = "findServerAram")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<AramSearch>> FindAram(ulong guildId, [MaxLength(40)] string matchId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new FindAramPlayersCommand(UserId, matchId), cancellationToken));

    [HttpGet("dota2/meta", Name = "getDotaMeta")]
    public async Task<ActionResult<DotaMetaPage>> Meta(ulong guildId, MetaPatch? patch, [Range(0, 5)] int? position, MetaRank? rank, CancellationToken cancellationToken)
    {
        var saved = (await sender.Send(new GetDotaMetaSettingsQuery(guildId), cancellationToken)).Value;
        // Every hero is sent: the page itself orders them and hides the rare ones.
        var filter = new MetaFilter(patch ?? saved.Patch, position ?? 0, rank ?? saved.Rank, MetaSort.Score, 0);
        var found = (await sender.Send(new GetGameFeaturesQuery(guildId, UserId, filter), cancellationToken)).Value;
        string? problem = found.SearchError ?? found.MetaError;
        return new DotaMetaPage(found.SearchEnabled, filter.Patch, filter.Position, filter.Rank, found.Search?.PatchName, found.Search?.Since, found.Search?.FetchedAt ?? found.Heroes?.FetchedAt, found.Search?.Matches ?? 0,
            found.Search?.Heroes.Select(hero => new MetaHeroRow(hero.HeroId, hero.Name, hero.Image, hero.Games, hero.WinRate, hero.PickRate, hero.Score, DotaBuilds.Stratz(hero.HeroId), DotaBuilds.ProTracker(hero.Name))).ToArray(),
            found.Search is not null || found.Heroes is null ? [] : found.Heroes.Lanes.Select(lane => new MetaLane(lane.Key,
                lane.Value.Select(hero => new MetaHeroRow(hero.HeroId, hero.Name, hero.Image, hero.Games, hero.WinRate, null, null, DotaBuilds.Stratz(hero.HeroId), DotaBuilds.ProTracker(hero.Name))).ToArray())).ToArray(),
            problem is not null, Member.Administrator ? problem : null);
    }

    [HttpGet("dota2/meta/posts", Name = "getMetaPosts")]
    [ServerMember(Administrator = true)]
    public async Task<ActionResult<MetaPostsPage>> Posts(ulong guildId, [FromServices] IEnumerable<IHeroMetaSource> sources, CancellationToken cancellationToken)
    {
        var saved = (await sender.Send(new GetDotaMetaSettingsQuery(guildId), cancellationToken)).Value;
        var places = await discord.PlacesAsync(guildId, cancellationToken);
        return new MetaPostsPage(new MetaPosts(saved.Schedule, saved.ChannelId, saved.Day, saved.Hour, saved.Count, saved.Rank, saved.Patch, saved.Sort, saved.MinPickRate), saved.LastPostedAt,
            sources.Any(source => source.Enabled), places.Channels, DotaMetas.Counts, DotaMetas.MinPickRates);
    }

    [HttpPut("dota2/meta/posts", Name = "saveMetaPosts")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> SavePosts(ulong guildId, MetaPosts input, CancellationToken cancellationToken)
    {
        if (input.ChannelId is { } channel && (await discord.PlacesAsync(guildId, cancellationToken)).Channels.All(item => item.Id != channel))
            return Refused(new ErrorDescriptor("Features.NoChannel", "Choose or create a channel first."));
        return Done(await SaveAsync(guildId, input, cancellationToken));
    }

    /// <summary>Makes a channel for the meta and chooses it.</summary>
    [HttpPost("dota2/meta/posts/channel", Name = "createMetaChannel")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<TextChannel>> CreateChannel(ulong guildId, CancellationToken cancellationToken)
    {
        if (await discord.CreateChannelAsync(guildId, "dota-meta", cancellationToken) is not { } channel)
            return Refused(new ErrorDescriptor("Settings.Channel", "App_Cfg_ChannelFailed"));
        var saved = (await sender.Send(new GetDotaMetaSettingsQuery(guildId), cancellationToken)).Value;
        return Answer(await SaveAsync(guildId, new MetaPosts(saved.Schedule, channel.Id, saved.Day, saved.Hour, saved.Count, saved.Rank, saved.Patch, saved.Sort, saved.MinPickRate), cancellationToken), _ => channel);
    }

    [HttpPost("dota2/meta/posts/now", Name = "postMetaNow")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> PostNow(ulong guildId, CancellationToken cancellationToken)
    {
        var posted = await sender.Send(new PostDotaMetaCommand(guildId), cancellationToken);
        return posted.IsSuccess ? NoContent() : Refused(posted.Error);
    }

    /// <summary>Every ghost and map, in the reader's language. Built into the bot, so it changes only with a new version.</summary>
    [HttpGet("phasmophobia", Name = "getPhasmophobia")]
    public ActionResult<PhasmophobiaGuide> Phasmophobia(ulong guildId) => Ok(new PhasmophobiaGuide(GhostDatabase.EvidenceTypes.Select(type => type.Id).ToArray(),
        GhostDatabase.Difficulties.Select(item => new PhasmoDifficulty(item.Id, item.EvidenceCount)).ToArray(),
        GhostDatabase.For(CultureInfo.CurrentUICulture).Select(ghost => new GhostEntry(ghost, Shown(ghost))).ToArray(), Sightings.All, MapDatabase.For(CultureInfo.CurrentUICulture).Select(Entry).ToArray()));

    /// <summary>Every map with our own plans of its floors, where things are and how many hiding spots each difficulty leaves.</summary>
    [HttpGet("phasmophobia/maps", Name = "getPhasmoMaps")]
    public ActionResult<IReadOnlyList<PhasmoMap>> Maps(ulong guildId) => Ok(MapDatabase.For(CultureInfo.CurrentUICulture));

    [HttpGet("phasmophobia/data", Name = "getPhasmoData")]
    [ServerMember(Administrator = true)]
    public async Task<ActionResult<PhasmoData>> Data(ulong guildId, CancellationToken cancellationToken)
    {
        var patch = await patches.LatestAsync(cancellationToken);
        return new PhasmoData(patch, PhasmoDataChecks.All.Select(check => DataCheckStatus.For(check, patch)).ToArray());
    }

    private static EvidenceSets[] Shown(Ghost ghost) => (from count in Enumerable.Range(0, 4)
        from forced in Rules
        select new EvidenceSets(count, forced, EvidenceFinder.ShownSets(ghost, new FinderInput(new Dictionary<string, EvidenceMark>(), count, forced))
            .Select(set => (IReadOnlyList<string>)set.Order(StringComparer.Ordinal).ToArray()).ToArray())).ToArray();

    private static MapEntry Entry(PhasmoMap map) => new(map.Id, map.Name, map.Full.Size, map.Full.Floors, map.Full.RoomCount, string.Join(", ", map.Full.FuseBoxes.Select(spot => spot.Room).Distinct()), map.Tips,
        map.Source, null, map.Full.Hiding, [.. map.Full.HidingOpen.Select(players => players[0]), 0], [], map.Full.Cursed.Select(spot => new CursedPlace(spot.Item, spot.Place, null)).ToArray(), null);

    private Task<Result<DotaMetaSettings>> SaveAsync(ulong guildId, MetaPosts input, CancellationToken cancellationToken) => sender.Send(new SaveDotaMetaCommand(guildId, input.Schedule, input.ChannelId, input.Day, input.Hour,
        input.Count, input.Rank, input.Patch, input.Sort, input.MinPickRate), cancellationToken);

    private ActionResult Done(Result<DotaMetaSettings> result) => result.IsSuccess ? NoContent() : Refused(result.Error);
}
