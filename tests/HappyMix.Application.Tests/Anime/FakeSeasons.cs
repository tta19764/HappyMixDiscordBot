using HappyMix.Application.Abstractions.Media;

namespace HappyMix.Application.Tests.Anime;

/// <summary>Only number 2 is translated, and only into Ukrainian; nothing asks the real sites.</summary>
internal sealed class FakeNames : IAnimeNames
{
    public Task<IReadOnlyDictionary<int, AnimeNames>> GetAsync(IReadOnlyCollection<int> malIds, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyDictionary<int, AnimeNames>>(malIds.Where(id => id == 2).ToDictionary(id => id, _ => new AnimeNames("Назва", null)));
}

/// <summary>Seasons with one title each, so nothing asks the real AniList.</summary>
internal sealed class FakeSeasons : IAnimeSeasons
{
    public static AnimeTitle Title(string id, AnimeState state = AnimeState.Airing, int? episodes = 12, int? next = null, DateTimeOffset? nextAt = null, int popularity = 1) =>
        new(id, "Title " + id, null, null, null, AnimeFormat.Series, state, episodes, 24, null, next, nextAt, [], null, popularity);

    public AnimeTitle? Find(string id) => id is "1" or "2" ? Title(id) : id == "long" ? Title(id) with { Title = new string('a', 300) } : null;

    public Task<AnimeSnapshot> SeasonAsync(AnimeSeason season, CancellationToken cancellationToken) =>
        Task.FromResult(new AnimeSnapshot(new([Title("1")], []), DateTimeOffset.UtcNow, false));

    public Task<AnimeSnapshot> AnnouncedAsync(CancellationToken cancellationToken) =>
        Task.FromResult(new AnimeSnapshot(new([Title("3", AnimeState.Coming), Title("4", AnimeState.Coming, next: 1, nextAt: DateTimeOffset.UnixEpoch)], []), DateTimeOffset.UtcNow, false));

    public Task<AnimeSnapshot> RenewAnnouncedAsync(CancellationToken cancellationToken) => AnnouncedAsync(cancellationToken);

    public Task<AnimeSnapshot> AiringAsync(CancellationToken cancellationToken) =>
        Task.FromResult(new AnimeSnapshot(new([Title("2")], [new("2", 5, DateTimeOffset.UtcNow.AddHours(-1))]), DateTimeOffset.UtcNow, false));
}
