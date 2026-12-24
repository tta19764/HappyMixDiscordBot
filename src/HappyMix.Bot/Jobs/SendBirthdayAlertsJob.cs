using Discord;
using HappyMix.Application.Abstractions.Notifications;
using Discord.WebSocket;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Application.Guilds;
using HappyMix.Application.Quiet;
using HappyMix.Bot.Services;
using HappyMix.Application.Settings;
using MediatR;
using Microsoft.Extensions.Options;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>
/// Every 15 minutes, sends a DM to members who asked to hear about other members' birthdays (on the day and/or some days
/// before; each chosen time is its own message). Messages go out from the server's birthday hour (9:00 unless changed) in its time zone, wait while the person is in do-not-disturb, and are
/// sent once per birthday and year.
/// </summary>
[DisallowConcurrentExecution]
internal sealed partial class SendBirthdayAlertsJob(DiscordSocketClient discord, IBirthdayStore birthdays, ISender sender, IClock clock,
    IOptions<CommunityDefaults> community, DashboardNotices notices, ILogger<SendBirthdayAlertsJob> logger) : IJob
{
    public async Task Execute(IJobExecutionContext context)
    {
        var cancel = context.CancellationToken;
        if (discord.ConnectionState != ConnectionState.Connected)
            return;
        var now = clock.UtcNow;
        string language = community.Value.LanguageCode;
        await NoticeTodayAsync(now, cancel);
        foreach (var server in (await birthdays.AlertsAsync(cancel)).GroupBy(alert => alert.GuildId))
        {
            if (discord.GetGuild(server.Key) is not { } guild)
                continue;
            var settings = (await sender.Send(new GetGuildSettingsQuery(guild.Id), cancel)).Value;
            var zone = settings is not null && TimeZoneInfo.TryFindSystemTimeZoneById(settings.TimeZoneId, out var found) ? found : TimeZoneInfo.Utc;
            var local = TimeZoneInfo.ConvertTime(now, zone);
            if (local.Hour < (await sender.Send(new GetServerRulesQuery(guild.Id), cancel)).Value.BirthdayHour)
                continue;
            var today = DateOnly.FromDateTime(local.DateTime);
            var people = guild.Users.Where(user => !user.IsBot).ToDictionary(user => user.Id);
            var known = await birthdays.ListForAsync(people.Keys.ToArray(), cancel);
            foreach (var alert in server)
            {
                if (!people.ContainsKey(alert.UserId))
                    continue;
                var due = Due(known, alert.UserId, today, alert.DaysBefore);
                if (due.Count == 0)
                    continue;
                if ((await sender.Send(new GetQuietOverviewQuery(alert.UserId), cancel)).Value.QuietUntil is { } quiet && quiet > now)
                    continue;
                var lines = new List<string>();
                foreach (var birthday in due)
                    if (await birthdays.MarkSentAsync(guild.Id, alert.UserId, birthday.UserId, birthday.Next(today).Year, alert.DaysBefore, cancel))
                        lines.Add(people.TryGetValue(birthday.UserId, out var person) ? Format.Sanitize(person.DisplayName) : $"<@{birthday.UserId}>");
                if (lines.Count > 0)
                    await SendAsync(guild, alert.UserId, Text(language, guild.Name, lines, alert.DaysBefore, due[0].Next(today)), cancel);
            }
        }
    }

    /// <summary>From the birthday hour in each server's time zone, everyone's bell shows whose birthday it is today (once per birthday and year).</summary>
    private async Task NoticeTodayAsync(DateTimeOffset now, CancellationToken cancel)
    {
        // People who get a message on the day itself don't need it on the phone too.
        var written = (await birthdays.AlertsAsync(cancel)).Where(alert => alert.DaysBefore == 0).ToLookup(alert => alert.GuildId, alert => alert.UserId);
        foreach (var guild in discord.Guilds)
        {
            var settings = (await sender.Send(new GetGuildSettingsQuery(guild.Id), cancel)).Value;
            var zone = settings is not null && TimeZoneInfo.TryFindSystemTimeZoneById(settings.TimeZoneId, out var found) ? found : TimeZoneInfo.Utc;
            var local = TimeZoneInfo.ConvertTime(now, zone);
            if (local.Hour < (await sender.Send(new GetServerRulesQuery(guild.Id), cancel)).Value.BirthdayHour)
                continue;
            var today = DateOnly.FromDateTime(local.DateTime);
            var people = guild.Users.Where(user => !user.IsBot).ToDictionary(user => user.Id);
            foreach (var birthday in await birthdays.ListForAsync(people.Keys.ToArray(), cancel))
                if (birthday.Next(today) == today)
                    await notices.AddAsync(guild.Id, NoticeAudience.Everyone, "BirthdayToday", [people[birthday.UserId].DisplayName],
                        $"/members/{guild.Id}?tab=birthdays", $"birthday:{birthday.UserId}:{today.Year}", true, null, written[guild.Id].ToArray(), cancel);
        }
    }

    /// <summary>Other members whose next birthday is <paramref name="daysBefore"/> days after <paramref name="today"/>.</summary>
    internal static IReadOnlyList<Birthday> Due(IEnumerable<Birthday> all, ulong recipient, DateOnly today, int daysBefore) =>
        all.Where(birthday => birthday.UserId != recipient && birthday.Next(today) == today.AddDays(daysBefore)).ToArray();

    internal static string Text(string language, string server, IReadOnlyList<string> names, int daysBefore, DateOnly date)
    {
        string who = string.Join(", ", names);
        string when = date.ToString("d MMMM", System.Globalization.CultureInfo.GetCultureInfo(language is "uk" or "ru" ? language : "en"));
        return daysBefore == 0
            ? NotificationText.Get(language, "Birthday_AlertToday", who, Format.Sanitize(server))
            : NotificationText.Get(language, "Birthday_AlertSoon", who, Format.Sanitize(server), when, daysBefore);
    }

    private async Task SendAsync(SocketGuild guild, ulong recipient, string text, CancellationToken cancellationToken)
    {
        try
        {
            var user = await discord.Rest.GetUserAsync(recipient, new RequestOptions { CancelToken = cancellationToken });
            if (user is null)
                return;
            var channel = await user.CreateDMChannelAsync(new RequestOptions { CancelToken = cancellationToken });
            await channel.SendMessageAsync(text, allowedMentions: AllowedMentions.None, options: new RequestOptions { CancelToken = cancellationToken });
        }
        catch (Discord.Net.HttpException error)
        {
            LogNotSent(logger, guild.Id, recipient, error);
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Birthday message in server {GuildId} couldn't reach user {UserId}; their DMs may be closed")]
    private static partial void LogNotSent(ILogger logger, ulong guildId, ulong userId, Exception error);
}
