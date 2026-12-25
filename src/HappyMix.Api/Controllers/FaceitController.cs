using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;

namespace HappyMix.Api.Controllers;

public sealed record EloDay(DateOnly Day, int Elo);

/// <param name="LevelFrom">The Elo this level starts at.</param>
/// <param name="LevelTo">Where the next one starts; null at level 10.</param>
/// <param name="Week">Elo won or lost in 7 days, or since the first saved day; null with one day only.</param>
/// <param name="Month">The same for 30 days; null until there is more than a week.</param>
/// <param name="History">One Elo per day, oldest first, from when HappyMix began to save it.</param>
public sealed record FaceitPlayer(ulong UserId, string FaceitId, string Nickname, string Url, int? Level, int? Elo, int? LevelFrom, int? LevelTo, int Matches,
    double? WinRate, double? KillDeath, int? Week, int? Month, IReadOnlyList<EloDay> History, DateTimeOffset UpdatedAt);

/// <param name="Enabled">Whether the bot has a FACEIT key.</param>
/// <param name="Players">Members who share their stats, highest Elo first.</param>
public sealed record FaceitPage(bool Enabled, IReadOnlyList<FaceitPlayer> Players, int TeamSize, int HistoryDays);

/// <summary>Which maps suit the chosen members, best first.</summary>
/// <param name="Elo">Their average Elo.</param>
/// <param name="Marked">How many maps at the top to pick, and as many at the bottom to ban.</param>
public sealed record FaceitTeam(int? Elo, IReadOnlyList<TeamMap> Maps, int Marked);

/// <param name="ChannelId">One of the channels from getClipChannels.</param>
public sealed record FaceitMapsPostInput(ulong ChannelId, [Required, MinLength(1), MaxLength(Faceit.TeamSize)] IReadOnlyList<ulong> Members);

/// <param name="Link">A FACEIT room's address or match id.</param>
public sealed record FaceitRoomInput([Required, MaxLength(300)] string Link);

/// <param name="UserId">The server member behind the player, when they share their stats.</param>
/// <param name="Known">False when FACEIT didn't give their numbers.</param>
public sealed record FaceitRoomMember(string FaceitId, string Nickname, string Url, ulong? UserId, int? Level, int? Elo, bool Known, int Matches, double? WinRate, double? KillDeath);

public sealed record FaceitRoomTeam(string Name, int? Elo, IReadOnlyList<FaceitRoomMember> Players, IReadOnlyList<TeamMap> Maps);

/// <param name="Status">FACEIT's own word, like VOTING, READY, ONGOING or FINISHED.</param>
/// <param name="Map">The chosen map; null while it isn't.</param>
/// <param name="Teams">Always two.</param>
/// <param name="Ours">0 or 1, the reader's side or the one with more members; null when it can't be told.</param>
public sealed record FaceitRoomPage(string MatchId, string Url, string Status, string? Map, IReadOnlyList<FaceitRoomTeam> Teams, int? Ours);

/// <summary>FACEIT for Counter-Strike 2: Elo by day, maps for a team, and the opponents of a match.</summary>
[Route("api/v1/servers/{guildId}/games/cs2/faceit")]
[ServerMember]
public sealed class FaceitController(ISender sender, IDashboardDiscord discord, IMemoryCache memory) : ApiController
{
    /// <summary>One room can take 21 calls to FACEIT.</summary>
    private const int RoomsAtOnce = 10;
    private static readonly TimeSpan RoomsFor = TimeSpan.FromMinutes(10);

    [HttpGet(Name = "getFaceit")]
    public async Task<ActionResult<FaceitPage>> Get(ulong guildId, CancellationToken cancellationToken)
    {
        var found = (await sender.Send(new GetFaceitMembersQuery(guildId, await PeopleAsync(guildId, cancellationToken)), cancellationToken)).Value;
        return new FaceitPage(found.Enabled, found.Members.Select(member =>
        {
            var card = member.Profile;
            (int From, int? To)? range = card.Level is { } level ? GameStats.FaceitLevelRange(level) : null;
            bool older = card.EloHistory.Count > 0 && card.EloHistory[0].Day < found.Today.AddDays(-7);
            return new FaceitPlayer(member.UserId, card.FaceitId, card.Nickname, PlayerUrl(card.Nickname), card.Level, card.Elo, range?.From, range?.To, card.Matches, card.WinRate, card.KillDeath,
                Faceit.EloChange(card, found.Today, 7), older ? Faceit.EloChange(card, found.Today, 30) : null, card.EloHistory.Select(point => new EloDay(point.Day, point.Elo)).ToArray(), member.UpdatedAt);
        }).ToArray(), Faceit.TeamSize, Faceit.HistoryDays);
    }

    /// <param name="members">Up to five members who share their stats; others are left out.</param>
    [HttpGet("maps", Name = "getFaceitMaps")]
    public async Task<ActionResult<FaceitTeam>> Maps(ulong guildId, [FromQuery, Required, MinLength(1), MaxLength(Faceit.TeamSize)] ulong[] members, CancellationToken cancellationToken)
    {
        var people = await PeopleAsync(guildId, cancellationToken);
        var found = (await sender.Send(new GetFaceitMembersQuery(guildId, members.Intersect(people).ToArray()), cancellationToken)).Value;
        var team = found.Members.Select(member => member.Profile).ToArray();
        var maps = Faceit.Rate(team, found.Pool);
        return new FaceitTeam(Average(team), maps, Faceit.Marked(maps));
    }

    /// <summary>Posts which maps suit the chosen members in a Discord channel.</summary>
    [HttpPost("maps/posts", Name = "postFaceitMaps")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Post(ulong guildId, FaceitMapsPostInput input, CancellationToken cancellationToken)
    {
        if ((await discord.ClipPostChannelsAsync(guildId, UserId, cancellationToken)).All(channel => channel.Id != input.ChannelId))
            return Refused(new ErrorDescriptor("Combos.NoChannel", "Combos_NoChannel"));
        var team = input.Members.Intersect(await PeopleAsync(guildId, cancellationToken)).ToArray();
        var posted = await sender.Send(new PostFaceitMapsCommand(guildId, input.ChannelId, UserId, team), cancellationToken);
        return posted.IsSuccess ? NoContent() : Refused(posted.Error);
    }

    /// <summary>Both teams of a FACEIT match and the maps that suit them, also before it starts.</summary>
    [HttpPost("room", Name = "findFaceitRoom")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<FaceitRoomPage>> Room(ulong guildId, FaceitRoomInput input, CancellationToken cancellationToken)
    {
        if (!MayAsk())
            return Refused(new ErrorDescriptor("Faceit.Busy", "Faceit_Busy"));
        return Answer(await sender.Send(new GetFaceitRoomQuery(guildId, await PeopleAsync(guildId, cancellationToken), UserId, input.Link), cancellationToken), view =>
            new FaceitRoomPage(view.Room.MatchId, "https://www.faceit.com/en/cs2/room/" + view.Room.MatchId, view.Room.Status, view.Room.Map is { } map ? Faceit.NameOf(map) : null,
                view.Sides.Select(side => new FaceitRoomTeam(side.Name, Average(side.Players.Select(player => player.Profile).OfType<Cs2Profile>()),
                    side.Players.Select(item => new FaceitRoomMember(item.Player.FaceitId, item.Player.Nickname, PlayerUrl(item.Player.Nickname), item.UserId,
                        item.Profile?.Level ?? item.Player.Level, item.Profile?.Elo, item.Profile is not null, item.Profile?.Matches ?? 0, item.Profile?.WinRate, item.Profile?.KillDeath))
                        .OrderByDescending(player => player.Elo ?? 0).ToArray(), side.Maps)).ToArray(), view.OurSide));
    }

    private async Task<ulong[]> PeopleAsync(ulong guildId, CancellationToken cancellationToken) =>
        (await discord.PeopleAsync(guildId, cancellationToken)).Values.Where(person => person is { InServer: true, IsBot: false }).Select(person => person.Id).Append(UserId).Distinct().ToArray();

    private static int? Average(IEnumerable<Cs2Profile> team) =>
        team.Average(player => (double?)player.Elo) is { } elo ? (int)Math.Round(elo, MidpointRounding.AwayFromZero) : null;

    private static string PlayerUrl(string nickname) => "https://www.faceit.com/en/players/" + Uri.EscapeDataString(nickname);

    private bool MayAsk()
    {
        var count = memory.GetOrCreate(("faceit-rooms", UserId), entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = RoomsFor;
            return new System.Runtime.CompilerServices.StrongBox<int>();
        })!;
        return Interlocked.Increment(ref count.Value) <= RoomsAtOnce;
    }
}
