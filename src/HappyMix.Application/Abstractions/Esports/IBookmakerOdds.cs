using HappyMix.Domain.Esports;

namespace HappyMix.Application.Abstractions.Esports;

/// <summary>What bookmakers pay on a series: how many coins each staked one brings back, the stake included.</summary>
public sealed record BookmakerLine(string Home, string Away, DateTimeOffset Start, decimal HomePays, decimal AwayPays);

/// <summary>Coefficients of upcoming series from an outside service. Empty while it has none, isn't set up or doesn't answer.</summary>
public interface IBookmakerOdds
{
    /// <summary>Whether the bot has a key for the service.</summary>
    bool Connected { get; }

    Task<IReadOnlyList<BookmakerLine>> LinesAsync(Esport game, CancellationToken cancellationToken = default);
}
