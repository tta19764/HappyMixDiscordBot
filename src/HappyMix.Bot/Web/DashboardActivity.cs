using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Activity;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>One member's activity in the chosen period, with what the cleanup panel needs.</summary>
public sealed record MemberActivityRow(ulong Id, string Name, string? Username, string? AvatarUrl, DateTimeOffset? JoinedAt, long VoiceSeconds,
    int Messages, DateTimeOffset? LastSeen, bool IsBot, bool Protected, long MutedSeconds = 0, bool LinkedActive = false);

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
    /// administrators are never offered, nor anyone whose linked account was active.
    /// </summary>
    public IEnumerable<MemberActivityRow> InactiveMembers => Members
        .Where(member => !member.IsBot && !member.Protected && !member.LinkedActive && (member.JoinedAt is null || member.JoinedAt < IdleBefore)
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
    [HttpGet("/activity/{guildId}")]
    public async Task<IActionResult> Activity(ulong guildId, string? view, string? range, int? idle, [FromServices] IActivityStore activity,
        [FromServices] TimeProvider time, [FromServices] HappyMix.Bot.Services.NewcomerWatcher newcomers, [FromServices] IServerAdministration administration)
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
        var (allUsers, available) = await ServerAdministration.UsersAsync(guild, cancel);
        // Temporary members still waiting to leave voice don't count anywhere in the stats.
        var users = allUsers.Where(user => !newcomers.IsTemporary(guildId, user.Id)).ToArray();

        var members = users.Select(user =>
        {
            var total = memberTotals.GetValueOrDefault(user.Id);
            return new MemberActivityRow(user.Id, user.DisplayName, user.Username, user.GetDisplayAvatarUrl(size: 64), user.JoinedAt,
                total?.VoiceSeconds ?? 0, total?.Messages ?? 0, total?.LastSeen, user.IsBot,
                Protected: ServerAdministration.Protected(guild, user), MutedSeconds: total?.MutedSeconds ?? 0);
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

        var channels = guild.Channels.Where(ServerAdministration.Listed)
            .Select(channel =>
            {
                var total = channelTotals.GetValueOrDefault(channel.Id);
                string? category = (channel as INestedChannel)?.CategoryId is { } parent ? guild.GetCategoryChannel(parent)?.Name : null;
                int inVoice = channel is SocketVoiceChannel voice ? voice.ConnectedUsers.Count : 0;
                return new ChannelActivityRow(channel.Id, channel.Name, ServerAdministration.Kind(channel), category, channel.CreatedAt, total?.VoiceSeconds ?? 0, total?.Messages ?? 0,
                    total?.LastSeen, inVoice, ServerAdministration.Important(guild, channel.Id));
            }).ToList();

        if (view == "cleanup")
        {
            var active = (await sender.Send(new GetLastActiveQuery(guildId), cancel)).Value;
            members = members.Select(member => member with { LinkedActive = active.TryGetValue(member.Id, out var seen) && seen >= now.AddDays(-idleDays) }).ToList();
            // Tracking only knows messages since it started; Discord's newest message fills the gap for quiet-looking channels.
            var idleBefore = now.AddDays(-idleDays);
            var quiet = channels.Where(channel => channel.LastSeen is null || channel.LastSeen < idleBefore).Select(channel => channel.Id).ToArray();
            var newest = await administration.LastMessagesAsync(guildId, quiet, cancel);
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

    /// <summary>Kicks the chosen inactive members. The list is checked again, so a stale page can't remove someone active.</summary>
    [HttpPost("/activity/{guildId}/kick")]
    public Task<IActionResult> KickInactive(ulong guildId, ActivityCleanupForm form, [FromServices] IServerAdministration administration) =>
        CleanUpAsync(guildId, form, "Activity_Kicked", administration.KickInactiveAsync);

    /// <summary>Deletes the chosen inactive channels, after checking again that they're still quiet and not needed by the server.</summary>
    [HttpPost("/activity/{guildId}/delete-channels")]
    public Task<IActionResult> DeleteInactiveChannels(ulong guildId, ActivityCleanupForm form, [FromServices] IServerAdministration administration) =>
        CleanUpAsync(guildId, form, "Activity_Deleted", administration.DeleteQuietChannelsAsync);

    private async Task<IActionResult> CleanUpAsync(ulong guildId, ActivityCleanupForm form, string done,
        Func<ulong, ulong, IReadOnlyCollection<ulong>, int, CancellationToken, Task<CleanupResult>> clean)
    {
        if (await GetAdministratorAsync(guildId) is null || await GetDiscordMemberAsync(guildId) is not { } admin)
            return StatusCode(StatusCodes.Status403Forbidden);
        int idle = ActivityPage.IdleChoices.Contains(form.Idle) ? form.Idle : 30;
        var result = await clean(guildId, admin.Id, form.Ids, idle, HttpContext.RequestAborted);
        ActivityResult(text[done, result.Removed].Value, result.Skipped);
        return Redirect($"/activity/{guildId}?view=cleanup&idle={idle}");
    }

    private void ActivityResult(string message, int failed)
    {
        TempData["ActivityMessage"] = failed > 0 ? message + " " + text["Activity_Skipped", failed].Value : message;
        TempData["ActivityKind"] = failed > 0 ? "warning" : "success";
    }

    private async Task<IActionResult> ActivityForbiddenAsync(ulong guildId)
    {
        if (await GetDiscordMemberAsync(guildId) is null)
            return NotMember();
        return Forbidden(new ForbiddenPage(text["Logs_AdminsOnly"], text["Activity_AdminsOnlyText"], $"/availability/{guildId}", text["Logs_BackToAvailability"]));
    }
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
