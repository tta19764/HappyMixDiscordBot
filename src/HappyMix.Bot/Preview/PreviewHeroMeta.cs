using HappyMix.Application.Abstractions.Stats;

namespace HappyMix.Bot.Preview;

/// <summary>STRATZ for the preview: made-up win and pick rates of the heroes in <see cref="PreviewOpenDota"/>, different for every role and rank.</summary>
internal sealed class PreviewHeroMeta : IHeroMetaSource
{
    private const int Played = 184_000;

    public bool Enabled => true;

    public Task<StatsFetch<HeroMeta>> GetHeroMetaAsync(MetaFilter filter, CancellationToken cancellationToken)
    {
        var heroes = PreviewOpenDota.Heroes.Select((hero, index) =>
        {
            int seed = (hero.Id * 37 + filter.Position * 101 + (int)filter.Rank * 53 + (int)filter.Patch * 17) % 97;
            // Four heroes in a row share a role: they are picked there the most.
            bool home = filter.Position == 0 || index / 4 + 1 == filter.Position;
            double picks = home ? 4 + seed / 6.0 : seed / 40.0;
            int games = (int)(Played * picks / 100);
            return new RankedHero(hero.Id, hero.Name, $"https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/{hero.Key}.png", games, (int)(games * (44.5 + seed / 8.0) / 100), picks);
        }).Where(hero => hero.Games > 0).ToArray();
        return Task.FromResult(new StatsFetch<HeroMeta>(StatsStatus.Ok, new HeroMeta(filter, "7.41b", DateTimeOffset.UtcNow.AddDays(filter.Patch == MetaPatch.Current ? -19 : -7), DateTimeOffset.UtcNow, Played, heroes)));
    }

    /// <summary>Most pairs do about as well as their heroes; Faceless Void with Invoker and a few others do much better.</summary>
    public Task<StatsFetch<HeroPairs>> GetHeroPairsAsync(MetaRank rank, CancellationToken cancellationToken)
    {
        var heroes = PreviewOpenDota.Heroes.Select((hero, index) => new PairHero(hero.Id, hero.Name,
            $"https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/{hero.Key}.png",
            Enumerable.Range(0, 5).Select(role => index / 4 == role ? 9000 : hero.Id * (role + 3) % 7 * 250).ToArray())).ToArray();
        var pairs = heroes.SelectMany(one => heroes.Where(other => other.HeroId > one.HeroId).Select(other =>
        {
            int seed = (one.HeroId * 31 + other.HeroId * 17 + (int)rank * 7) % 89;
            int games = 400 + seed * 60, lanes = games / 3;
            double strength = (one.HeroId * 13 % 7 + other.HeroId * 13 % 7 - 6) / 2.0 + seed % 9 / 4.0 - 1 + ((one.HeroId, other.HeroId) is (41, 74) or (5, 8) or (26, 129) ? 5 : 0);
            return new HeroPair(one.HeroId, other.HeroId, games, (int)(games * (50 + strength) / 100), lanes, (int)(lanes * (36 + strength) / 100), (int)(lanes * (35 - strength) / 100));
        })).ToArray();
        return Task.FromResult(new StatsFetch<HeroPairs>(StatsStatus.Ok, new HeroPairs(DateTimeOffset.UtcNow.AddDays(-16), DateTimeOffset.UtcNow, heroes, pairs)));
    }
}
