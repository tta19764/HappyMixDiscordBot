namespace HappyMix.Application.Stats;

/// <summary>How much of a stats provider's free allowance the bot uses on its own.</summary>
public static class GameStatsLimits
{
    /// <summary>OpenDota's free calls a day without a key.</summary>
    public const int OpenDotaFreeCalls = 2000;

    /// <summary>The part jobs may use; the rest is kept for people's Refresh clicks.</summary>
    public const int OpenDotaBackgroundCalls = 1500;
}
