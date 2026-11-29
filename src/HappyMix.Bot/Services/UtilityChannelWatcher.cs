using Discord;
using Discord.WebSocket;

namespace HappyMix.Bot.Services;

/// <summary>
/// Adds TikTok and Instagram links posted in a server's CS2 map channels to its utility library, for the channel's map,
/// and reacts with ✅ when a video was added. Needs the privileged Message Content intent (<c>Utility:WatchChannels</c>,
/// on by default, plus the switch in the Discord Developer Portal); without the switch Discord refuses the connection,
/// so set it to false there.
/// </summary>
public sealed partial class UtilityChannelWatcher(DiscordSocketClient discord, UtilityLibrary library, IConfiguration configuration,
    ILogger<UtilityChannelWatcher> logger) : IHostedService
{
    public static bool Enabled(IConfiguration configuration) => configuration.GetValue("Utility:WatchChannels", true);

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (Enabled(configuration))
            discord.MessageReceived += OnMessageAsync;
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        discord.MessageReceived -= OnMessageAsync;
        return Task.CompletedTask;
    }

    private Task OnMessageAsync(SocketMessage message)
    {
        if (message is not SocketUserMessage { Author.IsBot: false, Channel: SocketTextChannel channel } user || !user.Content.Contains("http", StringComparison.Ordinal))
            return Task.CompletedTask;
        // Checking links takes a moment; the gateway handler returns at once.
        _ = Task.Run(async () =>
        {
            try
            {
                if (await library.ImportMessageAsync(channel.Guild.Id, channel.Id, user, CancellationToken.None) > 0)
                    await user.AddReactionAsync(new Emoji("✅"));
            }
            catch (Exception error) when (error is HttpRequestException or Discord.Net.HttpException or InvalidOperationException or TaskCanceledException)
            {
                LogFailed(logger, channel.Id, error.Message);
            }
        });
        return Task.CompletedTask;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't import utility links from channel {ChannelId}: {Reason}")]
    private static partial void LogFailed(ILogger logger, ulong channelId, string reason);
}
