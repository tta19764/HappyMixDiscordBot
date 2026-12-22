using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Configuration;

/// <summary>Options that follow changes of the configuration while the bot runs, for services that ask for plain <see cref="IOptions{T}"/>.</summary>
internal sealed class LiveOptions<T>(IOptionsMonitor<T> monitor) : IOptions<T> where T : class
{
    public T Value => monitor.CurrentValue;
}
