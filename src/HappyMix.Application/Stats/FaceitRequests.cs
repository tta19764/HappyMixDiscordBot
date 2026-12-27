using System.Text.Json;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Stats;

/// <summary>A member who shares their stats, with the FACEIT card of their first shown account that has one.</summary>
/// <param name="Before">Their season before the chosen one.</param>
public sealed record FaceitMember(ulong UserId, Cs2Profile Profile, DateTimeOffset UpdatedAt, SeasonBefore? Before = null);

/// <param name="Enabled">Whether the bot has a FACEIT key.</param>
/// <param name="Members">Highest Elo first.</param>
/// <param name="Pool">The maps played on FACEIT now.</param>
public sealed record FaceitMembers(bool Enabled, IReadOnlyList<FaceitMember> Members, IReadOnlyList<MapName> Pool, DateOnly Today, SeasonChoice? Season = null);

/// <param name="MemberIds">Everyone in the server who may be shown.</param>
/// <param name="Season">A FACEIT season's number or <see cref="SeasonStats.AllTime"/>; null for the usual one.</param>
public sealed record GetFaceitMembersQuery(ulong GuildId, IReadOnlyCollection<ulong> MemberIds, string? Season = SeasonStats.AllTime) : IQuery<FaceitMembers>;

/// <summary>Shares which maps suit up to five members in a channel.</summary>
public sealed record PostFaceitMapsCommand(ulong GuildId, ulong ChannelId, ulong UserId, IReadOnlyCollection<ulong> Team, string? Season = SeasonStats.AllTime) : ICommand;

/// <summary>Both teams of a FACEIT match and the maps that suit them.</summary>
/// <param name="Link">The room's address or the match id.</param>
public sealed record GetFaceitRoomQuery(ulong GuildId, IReadOnlyCollection<ulong> MemberIds, ulong UserId, string Link) : IQuery<FaceitRoomView>;

/// <param name="UserId">The server member behind the player; only for members who share their stats.</param>
/// <param name="Profile">Null when FACEIT didn't give the player's numbers.</param>
public sealed record FaceitRoomPlayer(FaceitRosterPlayer Player, ulong? UserId, Cs2Profile? Profile);

/// <param name="Maps">Best first.</param>
public sealed record FaceitRoomSide(string Name, IReadOnlyList<FaceitRoomPlayer> Players, IReadOnlyList<TeamMap> Maps);

/// <param name="OurSide">The side with the reader, or else with the most members; null when there's none or both are the same.</param>
public sealed record FaceitRoomView(FaceitRoom Room, IReadOnlyList<FaceitRoomSide> Sides, int? OurSide);

internal sealed class FaceitHandlers(ISender sender, IGameStatsDirectory directory, IGameFeatureStore store, IGameStatsStore matches, IEnumerable<IFaceitPublisher> publishers, IClock clock) :
    IQueryHandler<GetFaceitMembersQuery, FaceitMembers>, ICommandHandler<PostFaceitMapsCommand>, IQueryHandler<GetFaceitRoomQuery, FaceitRoomView>
{
    private static readonly ErrorDescriptor NoTeam = new("Faceit.NoTeam", "Faceit_NoTeam");
    private static readonly ErrorDescriptor TooSoon = new("Faceit.TooSoon", "Combos_TooSoon");
    private static readonly ErrorDescriptor NotPosted = new("Faceit.NotPosted", "Combos_Failed");
    private static readonly ErrorDescriptor BadLink = new("Faceit.BadLink", "Faceit_BadLink");
    private static readonly ErrorDescriptor NoMatch = new("Faceit.NoMatch", "Faceit_NoMatch");
    private static readonly ErrorDescriptor NoPlayers = new("Faceit.NoPlayers", "Faceit_NoPlayers");
    private static readonly ErrorDescriptor Down = new("Faceit.Down", "Faceit_Down");
    /// <summary>Two calls per player: a few at a time keeps clear of FACEIT's limits.</summary>
    private const int AtOnce = 5;

    public async Task<Result<FaceitMembers>> Handle(GetFaceitMembersQuery query, CancellationToken cancellationToken)
    {
        var stats = (await sender.Send(new GetServerStatsQuery(query.GuildId, query.MemberIds, StatsGame.Cs2), cancellationToken)).Value;
        var season = await SeasonStats.ViewAsync(matches, stats.Cards, query.Season, clock.UtcNow);
        var members = (season?.Cards ?? stats.Cards).Where(card => card.Cs2Profile is not null).GroupBy(card => card.UserId).Select(cards => cards.First())
            .Select(card => new FaceitMember(card.UserId, card.Cs2Profile!, card.Cs2!.ShownAt, card.Before))
            .OrderByDescending(member => member.Profile.Elo ?? 0).ThenByDescending(member => season?.Season is null ? 0 : member.Profile.Matches).ToArray();
        return new FaceitMembers(directory.Cs2Enabled, members, await PoolAsync(), DateOnly.FromDateTime(clock.UtcNow.UtcDateTime), season?.Choice);
    }

    public async Task<Result> Handle(PostFaceitMapsCommand command, CancellationToken cancellationToken)
    {
        var found = (await Handle(new GetFaceitMembersQuery(command.GuildId, command.Team, command.Season), cancellationToken)).Value;
        if (found.Members.Count == 0)
            return Result.Failure(NoTeam);
        if (publishers.FirstOrDefault() is not { } publisher)
            return Result.Failure(NotPosted);
        return await publisher.PublishAsync(new FaceitMapsPost(command.GuildId, command.ChannelId, command.UserId, found.Members,
            Faceit.Rate(found.Members.Select(member => member.Profile).ToArray(), found.Pool), found.Season?.Chosen), cancellationToken) switch
        {
            FaceitPosted.Posted => Result.Success(),
            FaceitPosted.TooSoon => Result.Failure(TooSoon),
            _ => Result.Failure(NotPosted)
        };
    }

    public async Task<Result<FaceitRoomView>> Handle(GetFaceitRoomQuery query, CancellationToken cancellationToken)
    {
        if (Faceit.MatchIdOf(query.Link) is not { } matchId)
            return Result.Failure<FaceitRoomView>(BadLink);
        var answer = await directory.GetFaceitRoomAsync(matchId, cancellationToken);
        if (answer.Profile is not { } room)
            return Result.Failure<FaceitRoomView>(answer.Status == StatsStatus.Error ? Down : NoMatch);
        if (room.Sides.Count != 2 || room.Sides.Any(side => side.Players.Count == 0))
            return Result.Failure<FaceitRoomView>(NoPlayers);

        var known = (await Handle(new GetFaceitMembersQuery(query.GuildId, query.MemberIds), cancellationToken)).Value;
        var members = known.Members.DistinctBy(member => member.Profile.FaceitId).ToDictionary(member => member.Profile.FaceitId);
        var profiles = new System.Collections.Concurrent.ConcurrentDictionary<string, Cs2Profile>();
        await Parallel.ForEachAsync(room.Sides.SelectMany(side => side.Players).DistinctBy(player => player.FaceitId),
            new ParallelOptions { MaxDegreeOfParallelism = AtOnce, CancellationToken = cancellationToken }, async (player, token) =>
            {
                // Members' cards are read again every hour anyway.
                var profile = members.TryGetValue(player.FaceitId, out var member) ? member.Profile : (await directory.GetFaceitPlayerAsync(player.FaceitId, token)).Profile;
                if (profile is not null)
                    profiles[player.FaceitId] = profile;
            });

        var pool = room.Pool.Count > 0 ? Faceit.Maps(room.Pool) : known.Pool;
        if (room.Pool.Count > 0 && Faceit.IsNewPool(room.Status, pool))
            await store.SaveCachedAsync(Faceit.PoolKey, JsonSerializer.Serialize(pool, GameStats.Json), clock.UtcNow);
        var sides = room.Sides.Select(side => new FaceitRoomSide(side.Name, side.Players.Select(player => new FaceitRoomPlayer(player,
                members.GetValueOrDefault(player.FaceitId)?.UserId, profiles.GetValueOrDefault(player.FaceitId))).ToArray(),
            Faceit.Rate(side.Players.Select(player => profiles.GetValueOrDefault(player.FaceitId)).OfType<Cs2Profile>().ToArray(), pool))).ToArray();
        return new FaceitRoomView(room, sides, OurSide(sides, query.UserId));
    }

    private static int? OurSide(FaceitRoomSide[] sides, ulong reader)
    {
        int own = Array.FindIndex(sides, side => side.Players.Any(player => player.UserId == reader));
        if (own >= 0)
            return own;
        int first = sides[0].Players.Count(player => player.UserId is not null), second = sides[1].Players.Count(player => player.UserId is not null);
        return first == second ? null : first > second ? 0 : 1;
    }

    private async Task<IReadOnlyList<MapName>> PoolAsync()
    {
        if (await store.GetCachedAsync(Faceit.PoolKey) is not { } saved)
            return Faceit.StartPool;
        try
        {
            return JsonSerializer.Deserialize<MapName[]>(saved.Payload, GameStats.Json) is { Length: >= Faceit.LeastPool } pool ? pool : Faceit.StartPool;
        }
        catch (JsonException)
        {
            return Faceit.StartPool;
        }
    }
}
