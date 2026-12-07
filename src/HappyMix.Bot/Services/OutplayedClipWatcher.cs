using System.Collections.Concurrent;
using Discord;
using Discord.WebSocket;
using HappyMix.Application.Clips;
using MediatR;

namespace HappyMix.Bot.Services;

/// <summary>
/// Puts Outplayed clip links posted in any text channel or thread into the clip library, takes them out when the
/// message is deleted, deletes a clip's message when an administrator removes the clip, and on request reads back
/// through channel history for older clips. Each clip remembers which channel's members may see it.
/// </summary>
public sealed partial class OutplayedClipWatcher(DiscordSocketClient discord, IServiceScopeFactory scopes, IConfiguration configuration,
    ILogger<OutplayedClipWatcher> logger) : IHostedService
{
    /// <summary>Messages read back per channel by a scan.</summary>
    public const int ScanDepth = 1000;
    private readonly ConcurrentDictionary<ulong, bool> scanning = new();

    public static bool Enabled(IConfiguration configuration) => configuration.GetValue("Clips:WatchChannels", true);

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (Enabled(configuration))
        {
            discord.MessageReceived += OnMessageAsync;
            discord.MessageUpdated += OnUpdatedAsync;
            discord.MessageDeleted += OnDeletedAsync;
        }
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        discord.MessageReceived -= OnMessageAsync;
        discord.MessageUpdated -= OnUpdatedAsync;
        discord.MessageDeleted -= OnDeletedAsync;
        return Task.CompletedTask;
    }

    /// <summary>Whether a scan of the server is running now.</summary>
    public bool Scanning(ulong guildId) => scanning.ContainsKey(guildId);

    /// <summary>Starts reading the server's text channels and open threads for older clips; false when one is already running.</summary>
    public bool StartScan(ulong guildId)
    {
        if (!Enabled(configuration) || discord.GetGuild(guildId) is not { } guild || !scanning.TryAdd(guildId, true))
            return false;
        _ = Task.Run(async () =>
        {
            int found = 0;
            try
            {
                foreach (var channel in guild.TextChannels.Where(channel => guild.CurrentUser.GetPermissions(channel) is { ViewChannel: true, ReadMessageHistory: true }))
                {
                    try
                    {
                        foreach (var message in await channel.GetMessagesAsync(ScanDepth).FlattenAsync())
                            if (message is IUserMessage { Author.IsBot: false } user)
                                found += await SaveAsync(channel, user);
                    }
                    catch (Discord.Net.HttpException error)
                    {
                        LogFailed(logger, channel.Id, error.Message);
                    }
                }
                LogScanned(logger, guildId, found);
            }
            finally
            {
                scanning.TryRemove(guildId, out _);
            }
        });
        return true;
    }

    /// <summary>
    /// Deletes a removed clip's Discord message. True when it is gone (or already was); false when the bot may not delete
    /// it (it needs Manage Messages) or Discord didn't answer.
    /// </summary>
    public async Task<bool> DeleteMessageAsync(ulong guildId, ulong channelId, ulong messageId)
    {
        try
        {
            var channel = discord.GetGuild(guildId)?.GetChannel(channelId) as IMessageChannel
                ?? await discord.Rest.GetChannelAsync(channelId) as IMessageChannel;
            if (channel is null)
                return true;
            await channel.DeleteMessageAsync(messageId);
            return true;
        }
        catch (Discord.Net.HttpException error) when (error.HttpCode == System.Net.HttpStatusCode.NotFound)
        {
            return true;
        }
        catch (Exception error) when (error is Discord.Net.HttpException or HttpRequestException or TaskCanceledException)
        {
            LogDeleteFailed(logger, channelId, messageId, error.Message);
            return false;
        }
    }

    private Task OnMessageAsync(SocketMessage message) => Watch(message);

    private Task OnUpdatedAsync(Cacheable<IMessage, ulong> before, SocketMessage after, ISocketMessageChannel channel) => Watch(after);

    private Task Watch(SocketMessage message)
    {
        if (message is not SocketUserMessage { Author.IsBot: false, Channel: SocketTextChannel channel } user
            || !user.Content.Contains("outplayed.tv", StringComparison.OrdinalIgnoreCase))
            return Task.CompletedTask;
        // Reading the clip's page takes a moment; the gateway handler returns at once.
        _ = Task.Run(async () =>
        {
            try
            {
                await SaveAsync(channel, user);
            }
            catch (Exception error) when (error is HttpRequestException or InvalidOperationException or TaskCanceledException)
            {
                LogFailed(logger, channel.Id, error.Message);
            }
        });
        return Task.CompletedTask;
    }

    private Task OnDeletedAsync(Cacheable<IMessage, ulong> message, Cacheable<IMessageChannel, ulong> channel)
    {
        if (discord.GetChannel(channel.Id) is not SocketGuildChannel guildChannel)
            return Task.CompletedTask;
        _ = Task.Run(async () =>
        {
            using var scope = scopes.CreateScope();
            await scope.ServiceProvider.GetRequiredService<ISender>().Send(new RemoveMessageClipsCommand(guildChannel.Guild.Id, message.Id));
        });
        return Task.CompletedTask;
    }

    private async Task<int> SaveAsync(SocketTextChannel channel, IUserMessage message)
    {
        if (OutplayedLinks.Find(message.Content).Count == 0)
            return 0;
        using var scope = scopes.CreateScope();
        var saved = await scope.ServiceProvider.GetRequiredService<ISender>().Send(new SaveOutplayedClipsCommand(channel.Guild.Id, channel.Id,
            ViewChannel(channel), message.Id, message.Author.Id, message.Timestamp, message.Content));
        return saved.IsSuccess ? saved.Value : 0;
    }

    /// <summary>
    /// The channel whose members may see a clip posted in <paramref name="channel"/>: a public thread's parent, else the
    /// channel (or private thread) itself.
    /// </summary>
    internal static ulong ViewChannel(SocketTextChannel channel) =>
        channel is SocketThreadChannel { IsPrivateThread: false, ParentChannel: { } parent } ? parent.Id : channel.Id;

    /// <summary>The channels a member may open in Discord, for which clips they see on the dashboard.</summary>
    public IReadOnlyCollection<ulong> VisibleChannels(ulong guildId, IGuildUser member) =>
        discord.GetGuild(guildId) is not { } guild ? []
            : guild.TextChannels.Where(channel => channel is not SocketThreadChannel && member.GetPermissions(channel).ViewChannel)
                .Select(channel => channel.Id).ToArray();

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't read Outplayed clips from channel {ChannelId}: {Reason}")]
    private static partial void LogFailed(ILogger logger, ulong channelId, string reason);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't delete the message {MessageId} of a removed clip in channel {ChannelId}: {Reason}")]
    private static partial void LogDeleteFailed(ILogger logger, ulong channelId, ulong messageId, string reason);

    [LoggerMessage(Level = LogLevel.Information, Message = "Clip scan of server {GuildId} done: {Found} new clips.")]
    private static partial void LogScanned(ILogger logger, ulong guildId, int found);
}
