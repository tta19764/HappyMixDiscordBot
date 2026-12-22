using HappyMix.Application.Abstractions.Media;

namespace HappyMix.Bot.Preview;

/// <summary>The real catalog, with League of Legends known: IGDB needs keys that the preview doesn't have, and Steam doesn't sell it.</summary>
internal sealed class PreviewMedia(IMediaCatalog catalog) : IMediaCatalog, IDisposable
{
    private static readonly MediaInfo League = new("game", "igdb", "115", "League of Legends", "https://www.leagueoflegends.com/",
        "https://images.igdb.com/igdb/image/upload/t_cover_big/co49wj.jpg", 2009, null, [], null, null, null, []);

    public bool SupportsFilms => catalog.SupportsFilms;

    public Task<IReadOnlyList<MediaEpisode>> EpisodesAsync(MediaRef reference, DateTimeOffset since, DateTimeOffset until, CancellationToken cancellationToken) =>
        catalog.EpisodesAsync(reference, since, until, cancellationToken);

    public Task<IReadOnlyList<MediaInfo>> SearchAsync(string kind, string query, CancellationToken cancellationToken) => catalog.SearchAsync(kind, query, cancellationToken);

    public Task<MediaInfo?> LookupAsync(string url, CancellationToken cancellationToken) => catalog.LookupAsync(url, cancellationToken);

    public Task<MediaInfo?> GetAsync(MediaRef reference, CancellationToken cancellationToken) =>
        reference == League.Ref ? Task.FromResult<MediaInfo?>(League) : catalog.GetAsync(reference, cancellationToken);

    public void Dispose() => (catalog as IDisposable)?.Dispose();
}
