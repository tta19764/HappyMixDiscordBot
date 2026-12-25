using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

public sealed record ComboHeroChoice(int Id, string Name, string? ImageUrl);

/// <param name="Position">Where the hero plays in the combo, 1 (carry) to 5 (hard support).</param>
public sealed record ComboMember(int Id, string Name, string? ImageUrl, int Position);

/// <summary>How two heroes' common lane ended, in percent; the rest was even.</summary>
public sealed record ComboLane(double Won, double Lost, int Games);

/// <param name="WinRate">Percent of games won together; an estimate from the pairs for more than two heroes.</param>
/// <param name="Synergy">Percent points they win more than the same heroes apart.</param>
/// <param name="Games">Games together; for more than two heroes, those of the pair that played the least.</param>
public sealed record ComboRow(IReadOnlyList<ComboMember> Heroes, double WinRate, double Synergy, int Games, ComboLane? Lane);

/// <summary>Dota 2 heroes that win together, from STRATZ's last full weeks.</summary>
/// <param name="Enabled">STRATZ is set up.</param>
/// <param name="Estimated">The win rates are estimated from pairs: the combos have more than two heroes.</param>
/// <param name="Heroes">Every hero, to choose who has to be in the combo.</param>
/// <param name="LeastGames">How many games every pair in the combos has together at least.</param>
/// <param name="Failed">The newest numbers couldn't be read; older ones are shown when there are any.</param>
/// <param name="Reason">Why, for administrators.</param>
public sealed record HeroCombosPage(bool Enabled, bool Estimated, DateTimeOffset? Since, DateTimeOffset? FetchedAt, long Matches,
    IReadOnlyList<ComboHeroChoice> Heroes, IReadOnlyList<ComboRow> Combos, int LeastGames, bool Failed, string? Reason);

/// <summary>Combos to share: the first ones of a filter, or one alone when all its heroes are chosen.</summary>
/// <param name="ChannelId">One of the channels from getClipChannels.</param>
/// <param name="Count">How many; a long list ends earlier when Discord's message is full.</param>
public sealed record ComboPostInput(ulong ChannelId, [Range(2, 5)] int Size, [MaxLength(5)] IReadOnlyList<int>? Roles, [MaxLength(5)] IReadOnlyList<int>? Heroes, MetaRank Rank, ComboSort Sort,
    bool Losing, [Range(HeroCombos.LeastGames, 100_000)] int? Games, [Range(1, 10)] int Count);

[Route("api/v1/servers/{guildId}/games/dota2/combos")]
[ServerMember]
public sealed class HeroCombosController(ISender sender, IDashboardDiscord discord) : ApiController
{
    /// <param name="roles">Positions 1 to 5 the combo has to fill.</param>
    /// <param name="heroes">Heroes that have to be in it.</param>
    /// <param name="losing">Also combos that win less than half of their games.</param>
    /// <param name="games">How many games every pair needs together; without it as many as still leave a list.</param>
    [HttpGet(Name = "getHeroCombos")]
    public async Task<ActionResult<HeroCombosPage>> Combos(ulong guildId, [FromQuery, MaxLength(5)] int[]? roles, [FromQuery, MaxLength(5)] int[]? heroes,
        CancellationToken cancellationToken, [Range(2, 5)] int size = 2, MetaRank rank = MetaRank.All, ComboSort sort = ComboSort.Strength, bool losing = false,
        [Range(HeroCombos.LeastGames, 100_000)] int? games = null)
    {
        var found = (await sender.Send(new FindHeroCombosQuery(Filter(size, roles, heroes, rank, sort, losing, games)), cancellationToken)).Value;
        return new HeroCombosPage(found.Enabled, size > 2, found.Pairs?.Since, found.Pairs?.FetchedAt, found.Pairs?.Matches ?? 0,
            found.Pairs?.Heroes.Select(hero => new ComboHeroChoice(hero.HeroId, hero.Name, hero.Image)).ToArray() ?? [],
            found.Combos.Select(combo => new ComboRow(combo.Heroes.Select(hero => new ComboMember(hero.Hero.HeroId, hero.Hero.Name, hero.Hero.Image, hero.Position)).ToArray(),
                combo.WinRate, combo.Synergy, combo.Games, combo.Pair is { } pair && pair.Lanes >= HeroCombos.LeastLanes
                    ? new ComboLane(pair.LaneWins * 100.0 / pair.Lanes, pair.LaneLosses * 100.0 / pair.Lanes, pair.Lanes) : null)).ToArray(),
            found.Games, found.Error is not null, Member.Administrator ? found.Error : null);
    }

    /// <summary>Posts combos in a Discord channel for the member.</summary>
    [HttpPost("posts", Name = "postHeroCombos")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Post(ulong guildId, ComboPostInput input, CancellationToken cancellationToken)
    {
        if ((await discord.ClipPostChannelsAsync(guildId, UserId, cancellationToken)).All(channel => channel.Id != input.ChannelId))
            return Refused(new ErrorDescriptor("Combos.NoChannel", "Combos_NoChannel"));
        var posted = await sender.Send(new PostHeroCombosCommand(guildId, input.ChannelId, UserId,
            Filter(input.Size, input.Roles, input.Heroes, input.Rank, input.Sort, input.Losing, input.Games), input.Count), cancellationToken);
        return posted.IsSuccess ? NoContent() : Refused(posted.Error);
    }

    /// <summary>Only two heroes have a lane of their own.</summary>
    private static ComboFilter Filter(int size, IReadOnlyList<int>? roles, IReadOnlyList<int>? heroes, MetaRank rank, ComboSort sort, bool losing, int? games) =>
        new(size, (roles ?? []).Where(role => role is >= 1 and <= 5).Distinct().Take(size).ToArray(), (heroes ?? []).Distinct().Take(size).ToArray(), rank,
            size > 2 && sort == ComboSort.Lane ? ComboSort.Strength : sort, losing, games);
}
