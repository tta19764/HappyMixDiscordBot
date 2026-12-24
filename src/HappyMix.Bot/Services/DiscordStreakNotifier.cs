using System.Globalization;
using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Notifications;
using HappyMix.Application.Abstractions.Streaks;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Services;

/// <summary>
/// Reminds members of their streaks: a private message, a message in a channel that mentions only them, or a notice on their phone and
/// in the dashboard's bell. Discord messages have a button that says the day is done, and only the newest one stays.
/// </summary>
internal sealed partial class DiscordStreakNotifier(DiscordSocketClient discord, DashboardNotices notices, IPhonePushes phones, IOptions<CommunityDefaults> community,
    IConfiguration configuration, ILogger<DiscordStreakNotifier> logger) : IStreakNotifier
{
    private string Language => community.Value.LanguageCode;

    public async Task<StreakDelivery> RemindAsync(Streak streak, int days, DateOnly day, CancellationToken cancellationToken)
    {
        if (streak.Target == StreakTarget.App)
        {
            string[] about = [streak.Name, days.ToString(CultureInfo.InvariantCulture)];
            // The bell keeps one notice a day; phones hear every reminder.
            await notices.AddAsync(streak.GuildId, streak.UserId, PushChoices.StreakReminder, about, Page(streak), $"streak:{streak.Id:N}:{day:yyyyMMdd}", false, null, null, cancellationToken);
            phones.Send(new PhonePush(streak.GuildId, streak.UserId, PushChoices.StreakReminder, about, Page(streak)));
            return new StreakDelivery(false);
        }
        if (discord.ConnectionState != ConnectionState.Connected || discord.GetGuild(streak.GuildId) is not { } guild)
            return new StreakDelivery(true);
        var options = new RequestOptions { CancelToken = cancellationToken };
        try
        {
            IGuildUser? member = guild.GetUser(streak.UserId);
            member ??= await discord.Rest.GetGuildUserAsync(guild.Id, streak.UserId, options);
            if (member is null)
                return new StreakDelivery(false);
            await RemoveAsync(streak, cancellationToken);
            var channel = streak.Target == StreakTarget.Channel && streak.ChannelId is { } id && guild.GetTextChannel(id) is { } text && CanPost(guild, text, member) ? text : null;
            var buttons = new ComponentBuilder().WithButton(Text("Streaks_Dm_Done"), $"streak:done:{streak.Id:N}:{day:yyyyMMdd}", ButtonStyle.Success);
            if (Uri.TryCreate(configuration["Dashboard:PublicUrl"], UriKind.Absolute, out var site) && site.Scheme == Uri.UriSchemeHttps)
                buttons.WithButton(Text("Streaks_Dm_Open"), style: ButtonStyle.Link, url: new Uri(site, Page(streak)).ToString());
            var card = new EmbedBuilder().WithColor(new Color(0xf0a35eu)).WithTitle("🔥 " + Format.Sanitize(streak.Name))
                .WithDescription(Text("Streaks_Dm_NotDone") + (days > 0 ? "\n" + Text("Streaks_Dm_Days", days) : ""));
            if (streak.Target == StreakTarget.Channel && channel is null)
                card.WithFooter(Text("Streaks_Dm_NoChannel"));
            IMessageChannel to = channel is not null ? channel : await member.CreateDMChannelAsync(options);
            var sent = await to.SendMessageAsync(channel is null ? null : member.Mention, embed: card.Build(), components: buttons.Build(),
                allowedMentions: new AllowedMentions { UserIds = [streak.UserId] }, options: options);
            return new StreakDelivery(false, new StreakMessage(to.Id, sent.Id));
        }
        catch (Exception error) when (Expected(error, cancellationToken))
        {
            LogNotSent(logger, streak.UserId, error);
            return new StreakDelivery(false);
        }
    }

    public Task DoneAsync(Streak streak, int days, CancellationToken cancellationToken) => WithMessageAsync(streak, (channel, message, options) =>
        channel.ModifyMessageAsync(message, change =>
        {
            change.Embed = new EmbedBuilder().WithColor(new Color(0x72ddb4u)).WithTitle("🔥 " + Format.Sanitize(streak.Name))
                .WithDescription(Text("Streaks_Dm_DoneNow") + "\n" + Text("Streaks_Dm_Days", days)).Build();
            change.Components = new ComponentBuilder().Build();
        }, options), cancellationToken);

    public Task RemoveAsync(Streak streak, CancellationToken cancellationToken) =>
        WithMessageAsync(streak, (channel, message, options) => channel.DeleteMessageAsync(message, options), cancellationToken);

    /// <summary>Someone may have deleted the message or its channel; nothing depends on it.</summary>
    private async Task WithMessageAsync(Streak streak, Func<IMessageChannel, ulong, RequestOptions, Task> change, CancellationToken cancellationToken)
    {
        if (streak.Message is not { } message || discord.ConnectionState != ConnectionState.Connected)
            return;
        var options = new RequestOptions { CancelToken = cancellationToken };
        try
        {
            // Private chats aren't among the channels that Discord.Net knows, so the chat with the member is opened again.
            var channel = discord.GetChannel(message.ChannelId) as IMessageChannel;
            if (channel is null && await discord.Rest.GetUserAsync(streak.UserId, options) is { } user)
                channel = await user.CreateDMChannelAsync(options);
            if (channel?.Id == message.ChannelId)
                await change(channel, message.MessageId, options);
        }
        catch (Exception error) when (Expected(error, cancellationToken))
        {
            LogNotChanged(logger, streak.UserId, error);
        }
    }

    private static bool CanPost(SocketGuild guild, SocketTextChannel channel, IGuildUser member) =>
        member.GetPermissions(channel) is { ViewChannel: true, SendMessages: true }
        && guild.CurrentUser.GetPermissions(channel) is { ViewChannel: true, SendMessages: true, EmbedLinks: true };

    private static bool Expected(Exception error, CancellationToken cancellationToken) => error is Discord.Net.HttpException or HttpRequestException or TimeoutException
        || (error is OperationCanceledException && !cancellationToken.IsCancellationRequested);

    private string Text(string key, params object[] values) => NotificationText.Get(Language, key, values);

    private static string Page(Streak streak) => $"/app/servers/{streak.GuildId.ToString(CultureInfo.InvariantCulture)}/streaks";

    [LoggerMessage(Level = LogLevel.Information, Message = "A streak reminder couldn't reach user {UserId}; their DMs may be closed")]
    private static partial void LogNotSent(ILogger logger, ulong userId, Exception error);

    [LoggerMessage(Level = LogLevel.Debug, Message = "An older streak reminder of user {UserId} couldn't be changed")]
    private static partial void LogNotChanged(ILogger logger, ulong userId, Exception error);
}
