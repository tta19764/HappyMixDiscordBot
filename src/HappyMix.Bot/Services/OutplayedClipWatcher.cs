using System.Collections.Concurrent;
using Discord;
using Discord.WebSocket;
using HappyMix.Application.Clips;
using MediatR;

namespace HappyMix.Bot.Services;

/// <summary>
/// Puts Outplayed clip links posted in the server's public channels into the clip library, takes them out when the
/// message is deleted, and on an administrator's request reads back through channel history for older clips.
/// Channels and threads @everyone can't see are skipped, so the library shows nothing a member couldn't see in Discord.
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

    /// <summary>Starts reading the server's public channels for older clips; false when one is already running.</summary>
    public bool StartScan(ulong guildId)
    {
        if (!Enabled(configuration) || discord.GetGuild(guildId) is not { } guild || !scanning.TryAdd(guildId, true))
            return false;
        _ = Task.Run(async () =>
        {
            int found = 0;
            try
            {
                foreach (var channel in guild.TextChannels.Where(channel => channel is not SocketThreadChannel && Public(channel)
                    && guild.CurrentUser.GetPermissions(channel) is { ViewChannel: true, ReadMessageHistory: true }))
                {
                    try
                    {
                        foreach (var message in await channel.GetMessagesAsync(ScanDepth).FlattenAsync())
                            if (message is IUserMessage { Author.IsBot: false } user)
                                found += await SaveAsync(guildId, channel.Id, user);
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

    private Task OnMessageAsync(SocketMessage message) => Watch(message);

    private Task OnUpdatedAsync(Cacheable<IMessage, ulong> before, SocketMessage after, ISocketMessageChannel channel) => Watch(after);

    private Task Watch(SocketMessage message)
    {
        if (message is not SocketUserMessage { Author.IsBot: false, Channel: SocketTextChannel channel } user
            || !user.Content.Contains("outplayed.tv", StringComparison.OrdinalIgnoreCase) || !Public(channel))
            return Task.CompletedTask;
        // Reading the clip's page takes a moment; the gateway handler returns at once.
        _ = Task.Run(async () =>
        {
            try
            {
                await SaveAsync(channel.Guild.Id, channel.Id, user);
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

    private async Task<int> SaveAsync(ulong guildId, ulong channelId, IUserMessage message)
    {
        if (OutplayedLinks.Find(message.Content).Count == 0)
            return 0;
        using var scope = scopes.CreateScope();
        var saved = await scope.ServiceProvider.GetRequiredService<ISender>().Send(
            new SaveOutplayedClipsCommand(guildId, channelId, message.Id, message.Author.Id, message.Timestamp, message.Content));
        return saved.IsSuccess ? saved.Value : 0;
    }

    /// <summary>Whether @everyone can see the channel (a thread: its parent; private threads never).</summary>
    internal static bool Public(SocketGuildChannel channel)
    {
        if (channel is SocketThreadChannel thread)
        {
            if (thread.IsPrivateThread || thread.ParentChannel is not SocketGuildChannel parent)
                return false;
            channel = parent;
        }
        var everyone = channel.Guild.EveryoneRole;
        return channel.GetPermissionOverwrite(everyone)?.ViewChannel switch
        {
            PermValue.Deny => false,
            PermValue.Allow => true,
            _ => everyone.Permissions.ViewChannel
        };
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't read Outplayed clips from channel {ChannelId}: {Reason}")]
    private static partial void LogFailed(ILogger logger, ulong channelId, string reason);

    [LoggerMessage(Level = LogLevel.Information, Message = "Clip scan of server {GuildId} done: {Found} new clips.")]
    private static partial void LogScanned(ILogger logger, ulong guildId, int found);
}
