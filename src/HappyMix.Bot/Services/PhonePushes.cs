using System.Globalization;
using System.Text.Json;
using System.Threading.Channels;
using HappyMix.Api;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Notifications;
using HappyMix.Application.Abstractions.Quiet;
using HappyMix.Application.Quiet;
using HappyMix.Bot.Web;
using Microsoft.Extensions.Localization;

namespace HappyMix.Bot.Services;

/// <summary>
/// Puts the bell's notices on phones, one after another in the background. Do-not-disturb wins: during it nothing is sent,
/// and the notice stays in the bell. What already reaches the person as a Discord message, or from Nova Poshta's own app,
/// isn't sent here at all: whoever adds the notice says so.
/// </summary>
internal sealed partial class PhonePushes(FirebaseMessaging firebase, IPhonePushStore phones, IQuietStore quiet, IStringLocalizer<DashboardResources> text,
    IServiceProvider services, TimeProvider clock, ILogger<PhonePushes> logger) : BackgroundService, IPhonePushes
{
    // Far more than a busy evening makes; if Firebase is down for long, the oldest are no longer news.
    private readonly Channel<PhonePush> waiting = Channel.CreateBounded<PhonePush>(new BoundedChannelOptions(500) { FullMode = BoundedChannelFullMode.DropOldest, SingleReader = true });

    public bool Available => firebase.IsConfigured;

    public void Send(PhonePush push)
    {
        if (Available)
            waiting.Writer.TryWrite(push);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var push in waiting.Reader.ReadAllAsync(stoppingToken))
            try
            {
                await DeliverAsync(push, stoppingToken);
            }
            // One notice that can't be sent never stops the next ones.
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                LogFailed(logger, push.Kind, push.GuildId, error);
            }
    }

    internal async Task DeliverAsync(PhonePush push, CancellationToken cancellationToken)
    {
        bool one = push.Audience is not (NoticeAudience.Everyone or NoticeAudience.Admins);
        var now = clock.GetUtcNow();
        var found = (await phones.ListAsync(one ? push.Audience : null, now - PhoneSignIns.Lifetime, cancellationToken)).Where(phone => push.Except?.Contains(phone.UserId) != true).ToArray();
        if (found.Length == 0)
            return;
        var schedules = await quiet.GetManyAsync(found.Select(phone => phone.UserId).Distinct().ToArray());
        // Taken here and not in the constructor: it needs the notices, and they need this.
        var discord = services.GetRequiredService<IDashboardDiscord>();
        foreach (var person in found.GroupBy(phone => phone.UserId))
        {
            if (schedules.TryGetValue(person.Key, out var schedule) && QuietHours.Until(schedule, now) is not null)
                continue;
            if (await discord.FindMemberAsync(push.GuildId, person.Key, cancellationToken: cancellationToken) is not { } member
                || (push.Audience == NoticeAudience.Admins && !member.Administrator))
                continue;
            foreach (var phone in person)
                if (await firebase.SendAsync(phone.Address, Content(push, member.Server.Name, phone.Language), Keep(push.Kind), cancellationToken) == PushDelivery.UnknownPhone)
                    await phones.ForgetAsync(phone.Address, cancellationToken);
        }
    }

    /// <summary>What the app's notification library shows; <c>body</c> comes back to the app when the notification is opened.</summary>
    private Dictionary<string, string> Content(PhonePush push, string server, string language) => new()
    {
        ["title"] = server,
        ["message"] = Text(push, language),
        ["channelId"] = ChannelOf(push.Kind),
        ["body"] = JsonSerializer.Serialize(new { guildId = push.GuildId.ToString(CultureInfo.InvariantCulture), url = push.Url })
    };

    private string Text(PhonePush push, string language)
    {
        var (culture, texts) = (CultureInfo.CurrentCulture, CultureInfo.CurrentUICulture);
        try
        {
            CultureInfo.CurrentCulture = CultureInfo.CurrentUICulture = CultureInfo.GetCultureInfo(language);
            return NoticeText.Of(push.Kind, push.Args, (key, args) => text.Message(key, args).Value);
        }
        finally
        {
            (CultureInfo.CurrentCulture, CultureInfo.CurrentUICulture) = (culture, texts);
        }
    }

    private static TimeSpan Keep(string kind) => kind == "EventReminder" ? TimeSpan.FromMinutes(15) : TimeSpan.FromDays(1);

    /// <summary>The Android category it belongs to; the app makes these (src/push.ts) and people switch them in the phone's settings.</summary>
    internal static string ChannelOf(string kind) => kind switch
    {
        _ when kind.StartsWith("Event", StringComparison.Ordinal) => "events",
        _ when kind.StartsWith("Poll", StringComparison.Ordinal) || kind == "AppealVote" => "votes",
        _ when kind.StartsWith("Group", StringComparison.Ordinal) || kind == "EpisodeOut" => "groups",
        _ => "other"
    };

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't show the {Kind} notice of server {GuildId} on phones")]
    private static partial void LogFailed(ILogger logger, string kind, ulong guildId, Exception error);
}
