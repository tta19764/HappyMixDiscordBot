using Discord.WebSocket;

namespace HappyMix.Bot.Services;

/// <summary>
/// Tells open pages what changed in Discord itself: who came to, left or moved in voice (bots too, as the soundpad is one),
/// who is online, and who joined, left or changed their name or roles. Nothing about it is kept here.
/// </summary>
public sealed class LivePageWatcher(DiscordSocketClient discord, LiveHub hub) : IHostedService
{
    private static readonly TimeSpan VoicePause = TimeSpan.FromSeconds(1), StatusPause = TimeSpan.FromSeconds(5);

    public Task StartAsync(CancellationToken cancellationToken)
    {
        discord.UserVoiceStateUpdated += OnVoiceAsync;
        discord.PresenceUpdated += OnPresenceAsync;
        discord.GuildMemberUpdated += OnMemberAsync;
        discord.UserJoined += OnJoinedAsync;
        discord.UserLeft += OnLeftAsync;
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        discord.UserVoiceStateUpdated -= OnVoiceAsync;
        discord.PresenceUpdated -= OnPresenceAsync;
        discord.GuildMemberUpdated -= OnMemberAsync;
        discord.UserJoined -= OnJoinedAsync;
        discord.UserLeft -= OnLeftAsync;
        return Task.CompletedTask;
    }

    private Task OnVoiceAsync(SocketUser user, SocketVoiceState before, SocketVoiceState after)
    {
        if (before.VoiceChannel?.Id != after.VoiceChannel?.Id && (after.VoiceChannel ?? before.VoiceChannel)?.Guild is { } guild)
            hub.Refresh(guild.Id, "voice", VoicePause);
        return Task.CompletedTask;
    }

    private Task OnPresenceAsync(SocketUser user, SocketPresence? before, SocketPresence? after)
    {
        if (!user.IsBot && before?.Status != after?.Status)
            foreach (var guild in user.MutualGuilds)
                hub.Refresh(guild.Id, "statuses", StatusPause);
        return Task.CompletedTask;
    }

    private Task OnMemberAsync(Discord.Cacheable<SocketGuildUser, ulong> before, SocketGuildUser member) => People(member.Guild.Id);

    private Task OnJoinedAsync(SocketGuildUser member) => People(member.Guild.Id);

    private Task OnLeftAsync(SocketGuild guild, SocketUser user) => People(guild.Id);

    private Task People(ulong guildId)
    {
        hub.Refresh(guildId, "people", StatusPause);
        return Task.CompletedTask;
    }
}
