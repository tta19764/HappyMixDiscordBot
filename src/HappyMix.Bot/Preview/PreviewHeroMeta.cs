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
}
