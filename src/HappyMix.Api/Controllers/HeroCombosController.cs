using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Stats;
using MediatR;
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

[Route("api/v1/servers/{guildId}/games/dota2/combos")]
[ServerMember]
public sealed class HeroCombosController(ISender sender) : ApiController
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
        int[] positions = (roles ?? []).Where(role => role is >= 1 and <= 5).Distinct().Take(size).ToArray();
        // Only two heroes have a lane of their own.
        var filter = new ComboFilter(size, positions, (heroes ?? []).Distinct().Take(size).ToArray(), rank, size > 2 && sort == ComboSort.Lane ? ComboSort.Strength : sort, losing, games);
        var found = (await sender.Send(new FindHeroCombosQuery(filter), cancellationToken)).Value;
        return new HeroCombosPage(found.Enabled, size > 2, found.Pairs?.Since, found.Pairs?.FetchedAt, found.Pairs?.Matches ?? 0,
            found.Pairs?.Heroes.Select(hero => new ComboHeroChoice(hero.HeroId, hero.Name, hero.Image)).ToArray() ?? [],
            found.Combos.Select(combo => new ComboRow(combo.Heroes.Select(hero => new ComboMember(hero.Hero.HeroId, hero.Hero.Name, hero.Hero.Image, hero.Position)).ToArray(),
                combo.WinRate, combo.Synergy, combo.Games, combo.Pair is { } pair && pair.Lanes >= HeroCombos.LeastLanes
                    ? new ComboLane(pair.LaneWins * 100.0 / pair.Lanes, pair.LaneLosses * 100.0 / pair.Lanes, pair.Lanes) : null)).ToArray(),
            found.Games, found.Error is not null, Member.Administrator ? found.Error : null);
    }
}
