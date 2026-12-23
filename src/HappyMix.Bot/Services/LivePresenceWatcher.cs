using Discord;
using Discord.WebSocket;
using HappyMix.Application.Live;
using MediatR;

namespace HappyMix.Bot.Services;

/// <summary>
/// Turns Discord "Playing" statuses into play sessions for every member (each member's settings decide what is kept);
/// Steam's answers win when both see a game. Discord only sends statuses when the privileged Presence intent is on
/// (<c>Live:DiscordPresence</c>, plus the switch in the Discord Developer Portal); without it this watcher stays idle and
/// only Steam is used.
/// </summary>
public sealed partial class LivePresenceWatcher(DiscordSocketClient discord, ISender sender, IConfiguration configuration, LiveHub hub,
    ILogger<LivePresenceWatcher> logger) : IHostedService
{
    public static bool Enabled(IConfiguration configuration) => configuration.GetValue<bool>("Live:DiscordPresence");

    public bool IsEnabled => Enabled(configuration);

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (Enabled(configuration))
            discord.PresenceUpdated += OnPresenceUpdatedAsync;
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        discord.PresenceUpdated -= OnPresenceUpdatedAsync;
        return Task.CompletedTask;
    }

    /// <summary>The game in a status: the first "Playing" activity that is a game, if any.</summary>
    public static IActivity? Playing(IPresence? presence) =>
        presence?.Activities?.FirstOrDefault(activity => activity.Type == ActivityType.Playing && PlayRules.IsGame(activity.Name));

    /// <summary>When Discord says the game started, if it says.</summary>
    public static DateTimeOffset? Since(IActivity? activity) => (activity as RichGame)?.Timestamps?.Start;

    private async Task OnPresenceUpdatedAsync(SocketUser user, SocketPresence before, SocketPresence after)
    {
        if (user.IsBot)
            return;
        var game = Playing(after);
        if (game?.Name == Playing(before)?.Name)
            return;
        await ReportAsync(user.Id, game);
        foreach (var guild in user.MutualGuilds)
            hub.Refresh(guild.Id, "playing", TimeSpan.FromSeconds(3));
    }

    /// <summary>
    /// Every few minutes: confirms what everyone is still playing, so a long game stays open and a missed "stopped"
    /// is noticed. The same member in several servers is reported once.
    /// </summary>
    public async Task SweepAsync()
    {
        if (!Enabled(configuration) || discord.ConnectionState != ConnectionState.Connected)
            return;
        var seen = new HashSet<ulong>();
        foreach (var user in discord.Guilds.SelectMany(guild => guild.Users))
            if (!user.IsBot && Playing(user) is { } game && seen.Add(user.Id))
                await ReportAsync(user.Id, game);
    }

    private async Task ReportAsync(ulong userId, IActivity? game)
    {
        try
        {
            await sender.Send(new ReportPlayingCommand(userId, game?.Name, "discord", Since(game)));
        }
        catch (Exception error)
        {
            LogFailed(logger, userId, error);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Live status for user {UserId} couldn't be recorded")]
    private static partial void LogFailed(ILogger logger, ulong userId, Exception error);
}
