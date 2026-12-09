using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Activity;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>One member's activity in the chosen period, with what the cleanup panel needs.</summary>
public sealed record MemberActivityRow(ulong Id, string Name, string? Username, string? AvatarUrl, DateTimeOffset? JoinedAt, long VoiceSeconds,
    int Messages, DateTimeOffset? LastSeen, bool IsBot, bool Protected, long MutedSeconds = 0);

/// <summary>One channel's activity in the chosen period. <c>Kind</c> is "voice", "text" or "forum".</summary>
public sealed record ChannelActivityRow(ulong Id, string Name, string Kind, string? Category, DateTimeOffset CreatedAt, long VoiceSeconds,
    int Messages, DateTimeOffset? LastSeen, int InVoiceNow, bool Protected);

/// <summary>The Activity tab: stats for members and channels, and a panel to remove the inactive ones.</summary>
public sealed record ActivityPage(ulong GuildId, string GuildName, string View, string Range, int IdleDays, DateTimeOffset? TrackingSince,
    DateTimeOffset Now, IReadOnlyList<MemberActivityRow> Members, IReadOnlyList<ChannelActivityRow> Channels, IReadOnlyList<ActivityDay> Days,
    bool MembersAvailable, BannerModel? Banner)
{
    public static readonly string[] Views = ["overview", "members", "channels", "cleanup"];
    public static readonly string[] Ranges = ["7d", "30d", "90d", "all"];
    public static readonly int[] IdleChoices = [14, 30, 60, 90, 180];

    public static DateTimeOffset? Since(string range, DateTimeOffset now) => range switch
    {
        "7d" => now.AddDays(-7), "90d" => now.AddDays(-90), "all" => null, _ => now.AddDays(-30)
    };

    public DateTimeOffset IdleBefore => Now.AddDays(-IdleDays);

    /// <summary>True while tracking is younger than the idle period: "no activity" may only mean "not seen yet".</summary>
    public bool TrackingTooShort => TrackingSince is null || TrackingSince > IdleBefore;

    /// <summary>
    /// Members with no voice time or message since the idle date who also joined before it. Bots, the owner and
    /// administrators are never offered.
    /// </summary>
    public IEnumerable<MemberActivityRow> InactiveMembers => Members
        .Where(member => !member.IsBot && !member.Protected && (member.JoinedAt is null || member.JoinedAt < IdleBefore)
            && (member.LastSeen is null || member.LastSeen < IdleBefore))
        .OrderBy(member => member.LastSeen ?? DateTimeOffset.MinValue).ThenBy(member => member.JoinedAt);

    /// <summary>Channels with no voice time or message since the idle date, made before it, and nobody in them now.</summary>
    public IEnumerable<ChannelActivityRow> InactiveChannels => Channels
        .Where(channel => !channel.Protected && channel.CreatedAt < IdleBefore && channel.InVoiceNow == 0
            && (channel.LastSeen is null || channel.LastSeen < IdleBefore))
        .OrderBy(channel => channel.LastSeen ?? DateTimeOffset.MinValue).ThenBy(channel => channel.CreatedAt);

    public string Url(string? view = null, string? range = null, int? idle = null) =>
        $"/activity/{GuildId}?view={view ?? View}&range={range ?? Range}&idle={idle ?? IdleDays}";
}

/// <summary>The members and channels picked for removal in the cleanup panel.</summary>
public sealed class ActivityCleanupForm
{
    public List<ulong> Ids { get; set; } = [];
    public int Idle { get; set; } = 30;
}

public sealed partial class DashboardController
{
    private const int CleanupLimit = 100;

    [HttpGet("/activity/{guildId}")]
    public async Task<IActionResult> Activity(ulong guildId, string? view, string? range, int? idle, [FromServices] IActivityStore activity,
        [FromServices] TimeProvider time, [FromServices] HappyMix.Bot.Services.NewcomerWatcher newcomers)
    {
        if (await GetAdministratorAsync(guildId) is not { } guild)
            return await ActivityForbiddenAsync(guildId);
        RememberServer(guildId);
        ViewData["NavGuildName"] = guild.Name;
        view = ActivityPage.Views.Contains(view) ? view! : "overview";
        range = ActivityPage.Ranges.Contains(range) ? range! : "30d";
        int idleDays = idle is { } chosen && ActivityPage.IdleChoices.Contains(chosen) ? chosen : 30;
        var now = time.GetUtcNow();
        var since = ActivityPage.Since(range, now);
        var cancel = HttpContext.RequestAborted;
        var memberTotals = (await activity.MembersAsync(guildId, since, cancel)).ToDictionary(total => total.Id);
        var channelTotals = (await activity.ChannelsAsync(guildId, since, cancel)).ToDictionary(total => total.Id);
        var (allUsers, available) = await GuildUsersAsync(guild, cancel);
        // Temporary members still waiting to leave voice don't count anywhere in the stats.
        var users = allUsers.Where(user => !newcomers.IsTemporary(guildId, user.Id)).ToArray();

        var members = users.Select(user =>
        {
            var total = memberTotals.GetValueOrDefault(user.Id);
            return new MemberActivityRow(user.Id, user.DisplayName, user.Username, user.GetDisplayAvatarUrl(size: 64), user.JoinedAt,
                total?.VoiceSeconds ?? 0, total?.Messages ?? 0, total?.LastSeen, user.IsBot,
                Protected: user.Id == guild.OwnerId || user.GuildPermissions.Administrator, MutedSeconds: total?.MutedSeconds ?? 0);
        }).ToList();
        var known = members.Select(member => member.Id).ToHashSet();
        // Without the member list, rows come from tracked activity only (names fall back to the bot's cache).
        if (!available)
            members.AddRange(memberTotals.Values.Where(total => !known.Contains(total.Id)).Select(total =>
            {
                var user = guild.GetUser(total.Id);
                return new MemberActivityRow(total.Id, user?.DisplayName ?? "…" + (total.Id % 10000), user?.Username, user?.GetDisplayAvatarUrl(size: 64),
                    user?.JoinedAt, total.VoiceSeconds, total.Messages, total.LastSeen, user?.IsBot ?? false, Protected: true, total.MutedSeconds);
            }));

        var channels = guild.Channels.Where(channel => channel is (SocketVoiceChannel or SocketTextChannel or SocketForumChannel) and not SocketThreadChannel)
            .Select(channel =>
            {
                var total = channelTotals.GetValueOrDefault(channel.Id);
                string kind = channel switch { SocketStageChannel or SocketVoiceChannel => "voice", SocketForumChannel => "forum", _ => "text" };
                string? category = (channel as INestedChannel)?.CategoryId is { } parent ? guild.GetCategoryChannel(parent)?.Name : null;
                int inVoice = channel is SocketVoiceChannel voice ? voice.ConnectedUsers.Count : 0;
                // Channels the server relies on are kept out of cleanup: rules, system, AFK, updates and widget channels.
                bool important = channel.Id == guild.SystemChannel?.Id || channel.Id == guild.RulesChannel?.Id || channel.Id == guild.AFKChannel?.Id
                    || channel.Id == guild.PublicUpdatesChannel?.Id || channel.Id == guild.WidgetChannel?.Id || channel.Id == guild.SafetyAlertsChannel?.Id;
                return new ChannelActivityRow(channel.Id, channel.Name, kind, category, channel.CreatedAt, total?.VoiceSeconds ?? 0, total?.Messages ?? 0,
                    total?.LastSeen, inVoice, important);
            }).ToList();

        if (view == "cleanup")
        {
            // Tracking only knows messages since it started; Discord's newest message fills the gap for quiet-looking channels.
            var idleBefore = now.AddDays(-idleDays);
            var quiet = channels.Where(channel => channel.LastSeen is null || channel.LastSeen < idleBefore).Select(channel => channel.Id).ToArray();
            var newest = await LastMessagesAsync(guild, quiet, cancel);
            channels = channels.Select(channel => newest.GetValueOrDefault(channel.Id) is var at && at != default && (channel.LastSeen is null || at > channel.LastSeen)
                ? channel with { LastSeen = at } : channel).ToList();
        }

        var bots = guild.Users.Where(user => user.IsBot).Select(user => user.Id).ToArray();
        var days = await activity.DaysAsync(guildId, since ?? now.AddDays(-90), bots, cancel);
        var banner = TempData["ActivityMessage"] is string message
            ? new BannerModel(TempData["ActivityKind"] as string ?? "success", message)
            : null;
        return View("Activity", new ActivityPage(guildId, guild.Name, view, range, idleDays, await activity.TrackingSinceAsync(guildId, cancel), now,
            members, channels, days, available, banner));
    }

    /// <summary>Kicks the chosen inactive members. The list is checked again here, so a stale page can't remove someone active.</summary>
    [HttpPost("/activity/{guildId}/kick")]
    public async Task<IActionResult> KickInactive(ulong guildId, ActivityCleanupForm form, [FromServices] IActivityStore activity, [FromServices] TimeProvider time, [FromServices] ILogger<DashboardController> log)
    {
        if (await GetAdministratorAsync(guildId) is not { } guild || await GetDiscordMemberAsync(guildId) is not { } admin)
            return StatusCode(StatusCodes.Status403Forbidden);
        int idle = ActivityPage.IdleChoices.Contains(form.Idle) ? form.Idle : 30;
        var idleBefore = time.GetUtcNow().AddDays(-idle);
        var seen = (await activity.MembersAsync(guildId, null, HttpContext.RequestAborted)).ToDictionary(total => total.Id, total => total.LastSeen);
        int removed = 0, failed = 0;
        foreach (ulong id in form.Ids.Distinct().Take(CleanupLimit))
        {
            IGuildUser? user = guild.GetUser(id) ?? await ((IGuild)guild).GetUserAsync(id, CacheMode.AllowDownload);
            if (user is null || user.IsBot || user.Id == guild.OwnerId || user.GuildPermissions.Administrator
                || user.JoinedAt >= idleBefore || seen.GetValueOrDefault(id) >= idleBefore)
            {
                failed++;
                continue;
            }
            try
            {
                await user.KickAsync($"Inactive for {idle} days · HappyMix dashboard, by {admin.Username}");
                removed++;
            }
            catch (Discord.Net.HttpException)
            {
                failed++;
            }
        }
        LogCleanup(log, guildId, admin.Id, "members", removed, failed);
        ActivityResult(text["Activity_Kicked", removed].Value, failed);
        return Redirect($"/activity/{guildId}?view=cleanup&idle={idle}");
    }

    /// <summary>Deletes the chosen inactive channels, after checking again that they're still quiet and not needed by the server.</summary>
    [HttpPost("/activity/{guildId}/delete-channels")]
    public async Task<IActionResult> DeleteInactiveChannels(ulong guildId, ActivityCleanupForm form, [FromServices] IActivityStore activity,
        [FromServices] TimeProvider time, [FromServices] ILogger<DashboardController> log)
    {
        if (await GetAdministratorAsync(guildId) is not { } guild || await GetDiscordMemberAsync(guildId) is not { } admin)
            return StatusCode(StatusCodes.Status403Forbidden);
        int idle = ActivityPage.IdleChoices.Contains(form.Idle) ? form.Idle : 30;
        var idleBefore = time.GetUtcNow().AddDays(-idle);
        var seen = (await activity.ChannelsAsync(guildId, null, HttpContext.RequestAborted)).ToDictionary(total => total.Id, total => total.LastSeen);
        foreach (var (id, at) in await LastMessagesAsync(guild, form.Ids.Distinct().Take(CleanupLimit).ToArray(), HttpContext.RequestAborted))
            if (seen.GetValueOrDefault(id) is not { } tracked || at > tracked)
                seen[id] = at;
        var deleted = new List<ulong>();
        int failed = 0;
        foreach (ulong id in form.Ids.Distinct().Take(CleanupLimit))
        {
            var channel = guild.GetChannel(id);
            bool important = id == guild.SystemChannel?.Id || id == guild.RulesChannel?.Id || id == guild.AFKChannel?.Id
                || id == guild.PublicUpdatesChannel?.Id || id == guild.WidgetChannel?.Id || id == guild.SafetyAlertsChannel?.Id;
            if (channel is null or SocketCategoryChannel or SocketThreadChannel || important || channel.CreatedAt >= idleBefore
                || seen.GetValueOrDefault(id) >= idleBefore || channel is SocketVoiceChannel { ConnectedUsers.Count: > 0 })
            {
                failed++;
                continue;
            }
            try
            {
                await channel.DeleteAsync(new RequestOptions { AuditLogReason = $"Inactive for {idle} days · HappyMix dashboard, by {admin.Username}" });
                deleted.Add(id);
            }
            catch (Discord.Net.HttpException)
            {
                failed++;
            }
        }
        await activity.ForgetChannelsAsync(guildId, deleted, HttpContext.RequestAborted);
        LogCleanup(log, guildId, admin.Id, "channels", deleted.Count, failed);
        ActivityResult(text["Activity_Deleted", deleted.Count].Value, failed);
        return Redirect($"/activity/{guildId}?view=cleanup&idle={idle}");
    }

    /// <summary>
    /// When the newest message in each channel was posted, from Discord (any author, bots included). Channels the bot can't
    /// read are left out; at most 100 channels, 8 at a time.
    /// </summary>
    private static async Task<Dictionary<ulong, DateTimeOffset>> LastMessagesAsync(SocketGuild guild, IReadOnlyCollection<ulong> ids,
        CancellationToken cancellationToken)
    {
        var result = new System.Collections.Concurrent.ConcurrentDictionary<ulong, DateTimeOffset>();
        var channels = ids.Take(CleanupLimit).Select(guild.GetChannel).OfType<SocketTextChannel>().Where(channel => channel is not SocketThreadChannel);
        await Parallel.ForEachAsync(channels, new ParallelOptions { MaxDegreeOfParallelism = 8, CancellationToken = cancellationToken }, async (channel, cancel) =>
        {
            try
            {
                var messages = await channel.GetMessagesAsync(1, options: new RequestOptions { CancelToken = cancel }).FlattenAsync();
                if (messages.FirstOrDefault() is { } last)
                    result[channel.Id] = last.Timestamp;
            }
            catch (Discord.Net.HttpException)
            {
                // No Read Message History here: the tracked activity is all there is.
            }
        });
        return new Dictionary<ulong, DateTimeOffset>(result);
    }

    private void ActivityResult(string message, int failed)
    {
        TempData["ActivityMessage"] = failed > 0 ? message + " " + text["Activity_Skipped", failed].Value : message;
        TempData["ActivityKind"] = failed > 0 ? "warning" : "success";
    }

    /// <summary>Every member with join date and permissions. Needs the Server Members Intent; without it only the cache is used.</summary>
    private static async Task<(IReadOnlyList<IGuildUser> Users, bool Available)> GuildUsersAsync(SocketGuild guild, CancellationToken cancellationToken)
    {
        try
        {
            var users = await ((IGuild)guild).GetUsersAsync(CacheMode.AllowDownload, new RequestOptions { CancelToken = cancellationToken });
            return (users.ToArray(), true);
        }
        catch (Discord.Net.HttpException)
        {
            return (guild.Users.ToArray<IGuildUser>(), false);
        }
    }

    private async Task<IActionResult> ActivityForbiddenAsync(ulong guildId)
    {
        if (await GetDiscordMemberAsync(guildId) is null)
            return NotMember();
        return Forbidden(new ForbiddenPage(text["Logs_AdminsOnly"], text["Activity_AdminsOnlyText"], $"/availability/{guildId}", text["Logs_BackToAvailability"]));
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Activity cleanup in server {GuildId} by {AdminId}: removed {Removed} {What}, skipped {Failed}")]
    private static partial void LogCleanup(ILogger logger, ulong guildId, ulong adminId, string what, int removed, int failed);
}

/// <summary>
/// One bar chart by day (voice time or messages) with grid lines: the axis top is rounded up to a tidy step, voice in
/// hours (or minutes when every day is under an hour). With <paramref name="Split"/> each bar is two parts: unmuted time
/// under muted time, or members' messages under bots' messages.
/// </summary>
public sealed record ActivityChart(string Id, string Title, bool Voice, IReadOnlyList<ActivityDay> Days, bool ShowPeople = false, bool Split = true)
{
    public const int Lines = 4;

    public long Value(ActivityDay day) => Voice ? day.VoiceSeconds : day.Messages;

    /// <summary>The upper part of a bar: muted time or bots' messages (0 without <see cref="Split"/>).</summary>
    public long Upper(ActivityDay day) => !Split ? 0 : Math.Min(Value(day), Voice ? day.MutedSeconds : day.BotMessages);

    /// <summary>The lower part of a bar: unmuted time or members' messages.</summary>
    public long Lower(ActivityDay day) => Value(day) - Upper(day);

    /// <summary>Seconds per axis unit: 3600 (hours), 60 (minutes) or 1 (messages).</summary>
    public int Unit => !Voice ? 1 : Days.Count > 0 && Days.Max(day => day.VoiceSeconds) >= 3600 ? 3600 : 60;

    /// <summary>Distance between grid lines, in axis units.</summary>
    public double Step => NiceStep(Days.Count == 0 ? 0 : Days.Max(Value) / (double)Unit, Lines);

    public double Top => Step * Lines;

    /// <summary>Bar height in percent of the axis top.</summary>
    public double Height(ActivityDay day) => Height(Value(day));

    /// <summary>The height of <paramref name="value"/> (seconds or messages) in percent of the axis top.</summary>
    public double Height(long value) => Math.Min(100, value / (double)Unit * 100 / Top);

    /// <summary>Show a date under every n-th bar so labels don't crowd: about seven labels in all.</summary>
    public int LabelEvery => Math.Max(1, (int)Math.Ceiling(Days.Count / 7.0));

    /// <summary>The smallest 1, 2 or 5 times a power of ten that fits <paramref name="max"/> in <paramref name="lines"/> steps.</summary>
    public static double NiceStep(double max, int lines)
    {
        if (max <= 0)
            return 1;
        double raw = max / lines;
        double power = Math.Pow(10, Math.Floor(Math.Log10(raw)));
        foreach (double factor in new[] { 1d, 2, 5, 10 })
            if (factor * power >= raw - 1e-9)
                return Math.Max(factor * power, 1);
        return 10 * power;
    }
}
