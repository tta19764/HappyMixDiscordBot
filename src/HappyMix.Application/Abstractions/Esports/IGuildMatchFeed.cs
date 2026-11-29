using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Domain.Esports;

namespace HappyMix.Application.Abstractions.Esports;

public interface IGuildMatchFeed
{
    Task<EsportsMatchDay> GetMatchesAsync(DateTimeOffset now, string timeZoneId,
        GuildEsportsPreferences preferences, CancellationToken cancellationToken);

    /// <summary>The followed teams' matches over the seven local days from <paramref name="weekStart"/>.</summary>
    Task<IReadOnlyList<EsportsMatch>> GetWeekAsync(DateOnly weekStart, string timeZoneId, GuildEsportsPreferences preferences,
        CancellationToken cancellationToken);
}
