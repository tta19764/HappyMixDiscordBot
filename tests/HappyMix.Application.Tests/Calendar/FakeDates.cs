using System.Collections.Concurrent;
using HappyMix.Application.Abstractions.Media;

namespace HappyMix.Application.Tests.Calendar;

/// <summary>Dates a test sets, so nothing asks the real catalogs.</summary>
internal sealed class FakeDates : IReleaseDates
{
    public Dictionary<MediaRef, IReadOnlyList<MediaRelease>> Dates { get; } = [];
    public ConcurrentQueue<MediaRef> Learned { get; } = [];
    public List<MediaRef> Renewed { get; } = [];

    public Task<IReadOnlyDictionary<MediaRef, IReadOnlyList<MediaRelease>>> KnownAsync(IReadOnlyCollection<MediaRef> titles, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyDictionary<MediaRef, IReadOnlyList<MediaRelease>>>(Dates.Where(item => titles.Contains(item.Key)).ToDictionary());

    public Task<IReadOnlyDictionary<MediaRef, int>> MalIdsAsync(IReadOnlyCollection<MediaRef> titles, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyDictionary<MediaRef, int>>(titles.Where(title => title.Source == "anilist" && int.TryParse(title.ExternalId, out _)).ToDictionary(title => title, title => int.Parse(title.ExternalId, System.Globalization.CultureInfo.InvariantCulture)));

    public Task RenewAsync(IReadOnlyCollection<MediaRef> titles, CancellationToken cancellationToken)
    {
        Renewed.AddRange(titles);
        return Task.CompletedTask;
    }

    public void Learn(MediaRef title) => Learned.Enqueue(title);
}
