using HappyMix.Application.Abstractions.Media;

namespace HappyMix.Application.Anime;

/// <summary>An anime with where it is right now.</summary>
/// <param name="Out">Episodes that have aired; null when the catalog doesn't tell.</param>
public sealed record AnimeNow(AnimeTitle Title, AnimeState State, int? Out, AnimeEpisode? Next);

public static class AnimeRules
{
    /// <summary>The season of a day. New anime starts with the quarters, though the catalog's own winter begins in December.</summary>
    public static AnimeSeason SeasonOf(DateTimeOffset at) => new((SeasonName)((at.UtcDateTime.Month - 1) / 3), at.UtcDateTime.Year);

    public static AnimeSeason After(AnimeSeason season) =>
        season.Name == SeasonName.Autumn ? new(SeasonName.Winter, season.Year + 1) : season with { Name = season.Name + 1 };

    /// <summary>The titles of several answers, each once: the newest answer that has one wins. The most popular come first.</summary>
    public static IReadOnlyList<AnimeTitle> Merge(params AnimeSnapshot[] answers) => answers.Where(answer => answer.List is not null)
        .OrderByDescending(answer => answer.AskedAt).SelectMany(answer => answer.List!.Titles).DistinctBy(title => title.Id)
        .OrderByDescending(title => title.Popularity).ThenBy(title => title.Title, StringComparer.Ordinal).ToArray();

    /// <summary>
    /// Where each title is at <paramref name="now"/>. The answers can be hours old, so an episode that was next then may be
    /// out by now, and the one after it is next.
    /// </summary>
    public static IReadOnlyList<AnimeNow> At(DateTimeOffset now, IReadOnlyList<AnimeTitle> titles, IReadOnlyList<AnimeEpisode> episodes)
    {
        var known = episodes.ToLookup(episode => episode.AnimeId);
        return titles.Select(title => At(now, title, known[title.Id])).ToArray();
    }

    private static AnimeNow At(DateTimeOffset now, AnimeTitle title, IEnumerable<AnimeEpisode> episodes)
    {
        var told = title is { Next: { } number, NextAt: { } at } ? new AnimeEpisode(title.Id, number, at) : null;
        AnimeEpisode[] all = told is null || episodes.Any(episode => episode.Number == told.Number) ? [.. episodes] : [.. episodes, told];
        var next = all.Where(episode => episode.At > now).OrderBy(episode => episode.At).ThenBy(episode => episode.Number).FirstOrDefault();
        int? aired = all.Where(episode => episode.At <= now).Select(episode => (int?)episode.Number).Append(next?.Number - 1).Max();
        if (title.State == AnimeState.Finished)
            return new(title, AnimeState.Finished, title.Episodes ?? aired, null);
        if (title.Episodes is { } total && aired >= total && next is null)
            return new(title, AnimeState.Finished, total, null);
        if (title.State == AnimeState.Coming)
            return new(title, aired > 0 ? AnimeState.Airing : AnimeState.Coming, aired ?? 0, next);
        return new(title, title.State, aired, next);
    }
}
