namespace HappyMix.Application.Abstractions.Media;

/// <summary>What an anime is called in Ukrainian and in Russian; null where nobody has translated it yet.</summary>
public sealed record AnimeNames(string? Ukrainian, string? Russian);

/// <summary>Titles that AniList doesn't have: Ukrainian ones from Hikka and Russian ones from Shikimori.</summary>
public interface IAnimeNames
{
    /// <summary>The names by MyAnimeList id that are known. New ones are asked for and waited for a few seconds; the rest come with a later question.</summary>
    Task<IReadOnlyDictionary<int, AnimeNames>> GetAsync(IReadOnlyCollection<int> malIds, CancellationToken cancellationToken);
}
