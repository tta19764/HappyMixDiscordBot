namespace HappyMix.Application.Abstractions.Dashboard;

/// <summary>A repeated job as it is scheduled now.</summary>
/// <param name="Every">Minutes between runs.</param>
public sealed record JobState(string Name, int Every, DateTimeOffset? Previous, DateTimeOffset? Next, bool Running);

/// <summary>The bot's repeated jobs. The bot implements it.</summary>
public interface IJobSchedule
{
    Task<IReadOnlyList<JobState>> ListAsync(CancellationToken cancellationToken = default);

    /// <summary>Runs a job now, outside its schedule. False when there is no such job.</summary>
    Task<bool> RunAsync(string name, CancellationToken cancellationToken = default);
}
