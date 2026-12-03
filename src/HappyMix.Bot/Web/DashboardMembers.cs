using Discord.WebSocket;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Application.Guilds;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>One game on the Members page and who wants it, can play it, or won't.</summary>
public sealed record MemberGameRow(string Key, string Name, PlayerGame Sample, IReadOnlyList<MemberProfile> Want, IReadOnlyList<MemberProfile> Can,
    IReadOnlyList<MemberProfile> Wont);

/// <summary>A member's next birthday; others see only day and month.</summary>
public sealed record BirthdayRow(MemberProfile Member, Birthday Birthday, DateOnly Next, int InDays);

/// <summary>The public Members page: everyone's availability, games and birthdays.</summary>
public sealed record MembersPage(ulong GuildId, string GuildName, bool CanConfigure, string Tab, int MemberCount, MembersBoardModel? Board,
    IReadOnlyList<MemberGameRow> Games, string Filter, string? Search, IReadOnlyList<BirthdayRow> Birthdays, DateOnly Today)
{
    public static readonly string[] Tabs = ["availability", "games", "birthdays"];
    public static readonly string[] Filters = ["want", "all"];
}

/// <summary>A channel you were active in, for your Profile.</summary>
public sealed record ProfileChannelRow(string Name, bool Voice, long VoiceSeconds, int Messages);

/// <summary>
/// Your profile in a server: your activity there (voice time, messages, channels, by day) and your own settings: birthday,
/// Steam accounts, stats sharing, do-not-disturb, groups and linked accounts.
/// </summary>
public sealed record ProfilePage(ulong GuildId, string GuildName, bool IsAdmin, MemberProfile Me, Birthday? Birthday, int ThisYear, string Range,
    long VoiceSeconds, int Messages, DateTimeOffset? LastSeen, int? VoiceRank, int? MessageRank, int Ranked, IReadOnlyList<ActivityDay> Days,
    IReadOnlyList<ProfileChannelRow> Channels, DateTimeOffset? TrackingSince, IReadOnlyList<SteamAccount> Steam, bool SharesStats, int WantGames,
    int AllGames, int WeeklyQuiet, int DateQuiet, DateTimeOffset? QuietUntil, IReadOnlyList<(Guid Id, string Name)> Groups, BannerModel? Banner)
{
    /// <summary>Place among members with any activity of that kind in the period (1 = most), or null without any.</summary>
    public static int? Rank(IEnumerable<long> others, long mine) => mine <= 0 ? null : others.Count(value => value > mine) + 1;
}

/// <summary>The birthday form on the Profile page.</summary>
public sealed class BirthdayForm
{
    public int Month { get; set; }
    public int Day { get; set; }
    public int? Year { get; set; }
    public bool Remove { get; set; }
}

public sealed partial class DashboardController
{
    private const int MemberGamesShown = 150;

    [HttpGet("/members/{guildId}")]
    public async Task<IActionResult> Members(ulong guildId, string? tab, string? filter, string? q, [FromServices] IPlayerGameStore games,
        [FromServices] IBirthdayStore birthdays)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        tab = MembersPage.Tabs.Contains(tab) ? tab! : "availability";
        filter = MembersPage.Filters.Contains(filter) ? filter! : "want";
        var zone = await GetGuildZoneAsync(guildId, cancel);
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.UtcNow, zone).DateTime);
        var (profiles, available) = await memberDirectory.GetMembersAsync(guildId, cancel);
        var names = new MemberNames(profiles, available);
        var people = profiles.Values.Where(profile => !profile.IsBot && profile.InServer).ToArray();
        var ids = people.Select(profile => profile.Id).ToArray();

        MembersBoardModel? board = null;
        IReadOnlyList<MemberGameRow> gameRows = [];
        IReadOnlyList<BirthdayRow> birthdayRows = [];
        if (tab == "availability")
        {
            var data = (await sender.Send(new GetMembersAvailabilityQuery(guildId, ids, SelectedAvailabilityDate(zone), options.Value.TimeZoneId,
                IncludeMonth: true), cancel)).Value;
            board = new MembersBoardModel(data, names, member.Id, DayUrl: day => $"/members/{guildId}?date={day:yyyy-MM-dd}",
                Events: await LoadBoardEventsAsync(guildId, member.Id, data.Rows.Select(row => row.UserId), data.Date, data.TimeZone));
        }
        else if (tab == "games")
            gameRows = MemberGames(await games.ListForAsync(ids), names, filter, q);
        else
            birthdayRows = (await birthdays.ListForAsync(ids, cancel))
                .Select(birthday => (birthday, next: birthday.Next(today)))
                .Select(item => new BirthdayRow(names.Get(item.birthday.UserId), item.birthday, item.next, item.next.DayNumber - today.DayNumber))
                .OrderBy(row => row.InDays).ThenBy(row => row.Member.DisplayName, StringComparer.CurrentCultureIgnoreCase).ToArray();

        ViewData["NavGuildName"] = GuildName(guildId);
        return View("Members", new MembersPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, tab, people.Length, board,
            gameRows, filter, q, birthdayRows, today));
    }

    /// <summary>The availability board's old address on the Availability page.</summary>
    internal static string MembersAvailabilityUrl(ulong guildId, string? date) =>
        $"/members/{guildId}" + (DateOnly.TryParseExact(date, "yyyy-MM-dd", out _) ? "?date=" + date : "");

    /// <summary>Games on members' lists, one row per game, most wanted first. Won't-play-only games show with "all".</summary>
    public static IReadOnlyList<MemberGameRow> MemberGames(IEnumerable<PlayerGame> games, MemberNames names, string filter, string? search)
    {
        var rows = games.GroupBy(game => game.Key, StringComparer.OrdinalIgnoreCase).Select(group =>
        {
            MemberProfile[] Who(GamePreference preference) => group.Where(game => game.Preference == preference).Select(game => game.UserId).Distinct()
                .Select(names.Get).OrderBy(profile => profile.DisplayName, StringComparer.CurrentCultureIgnoreCase).ToArray();
            var sample = group.OrderByDescending(game => game.Provider is not null).First();
            return new MemberGameRow(group.Key, sample.Name, sample, Who(GamePreference.Want), Who(GamePreference.Can), Who(GamePreference.Wont));
        });
        if (filter == "want")
            rows = rows.Where(row => row.Want.Count > 0);
        if (!string.IsNullOrWhiteSpace(search))
            rows = rows.Where(row => row.Name.Contains(search.Trim(), StringComparison.CurrentCultureIgnoreCase));
        return rows.OrderByDescending(row => row.Want.Count).ThenByDescending(row => row.Can.Count)
            .ThenBy(row => row.Name, StringComparer.CurrentCultureIgnoreCase).Take(MemberGamesShown).ToArray();
    }

    [HttpGet("/profile/{guildId}")]
    public async Task<IActionResult> Profile(ulong guildId, string? range, [FromServices] IBirthdayStore birthdays, [FromServices] IPlayerGameStore games,
        [FromServices] IActivityStore activity)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        var guild = discord.GetGuild(guildId);
        range = ActivityPage.Ranges.Contains(range) ? range! : "30d";
        var since = ActivityPage.Since(range, clock.UtcNow);
        var (profiles, available) = await memberDirectory.GetMembersAsync(guildId, cancel);
        var me = new MemberNames(profiles, available).Get(member.Id) is { InServer: true } known ? known
            : new MemberProfile(member.Id, member.DisplayName, member.Username, member.GetDisplayAvatarUrl(), true, false);

        var everyone = await activity.MembersAsync(guildId, since, cancel);
        var mine = everyone.FirstOrDefault(total => total.Id == member.Id);
        var channels = (await activity.MemberChannelsAsync(guildId, member.Id, since, cancel))
            .Select(total => (total, channel: guild?.GetChannel(total.Id)))
            .Where(item => item.channel is not null)
            .Select(item => new ProfileChannelRow(item.channel!.Name, item.channel is SocketVoiceChannel, item.total.VoiceSeconds, item.total.Messages))
            .OrderByDescending(row => row.VoiceSeconds + row.Messages * 60L).Take(8).ToArray();
        var days = await activity.MemberDaysAsync(guildId, member.Id, since ?? clock.UtcNow.AddDays(-90), cancel);

        var myGames = await games.ListAsync(member.Id);
        var quiet = (await sender.Send(new HappyMix.Application.Quiet.GetQuietOverviewQuery(member.Id), cancel)).Value;
        var groups = await GetGroupActorAsync(guildId) is ({ } actor, _, _)
            && await sender.Send(new GetVisibleGroupsQuery(actor, MembersOnly: true), cancel) is { IsSuccess: true } visible
            ? visible.Value.Select(group => (group.Id, group.Name)).OrderBy(group => group.Name, StringComparer.CurrentCultureIgnoreCase).ToArray()
            : [];

        ViewData["NavGuildName"] = GuildName(guildId);
        return View("Profile", new ProfilePage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, me,
            await birthdays.GetAsync(member.Id, cancel), clock.UtcNow.Year, range,
            mine?.VoiceSeconds ?? 0, mine?.Messages ?? 0, mine?.LastSeen,
            ProfilePage.Rank(everyone.Select(total => total.VoiceSeconds), mine?.VoiceSeconds ?? 0),
            ProfilePage.Rank(everyone.Select(total => (long)total.Messages), mine?.Messages ?? 0),
            everyone.Count, days, channels, await activity.TrackingSinceAsync(guildId, cancel),
            await games.ListSteamAsync(member.Id), (await sender.Send(new HappyMix.Application.Stats.GetMyStatsQuery(member.Id), cancel)).Value.Shares,
            myGames.Count(game => game.Preference == GamePreference.Want), myGames.Count,
            quiet.Schedule.Weekly.Count, quiet.Schedule.Dates.Count(dates => dates.End > clock.UtcNow), quiet.QuietUntil,
            groups, TakeProfileBanner()));
    }

    /// <summary>The stats sharing switch on the Profile page (same as on My games), back to the Profile.</summary>
    [HttpPost("/profile/{guildId}/stats")]
    public async Task<IActionResult> ShareProfileStats(ulong guildId, bool share, bool pick, string[]? accounts)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var mine = await ShareStatsAsync(member.Id, guildId, share, pick, accounts);
        ProfileBanner("success", text[mine.Shares ? "Stats_Shared" : "Stats_Unshared"].Value);
        return Redirect($"/profile/{guildId}#settings");
    }

    [HttpPost("/profile/{guildId}/birthday")]
    public async Task<IActionResult> SaveBirthday(ulong guildId, BirthdayForm form, [FromServices] IBirthdayStore birthdays)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (form.Remove)
        {
            await birthdays.RemoveAsync(member.Id, HttpContext.RequestAborted);
            ProfileBanner("success", text["Profile_BirthdayRemoved"].Value);
        }
        else if (Birthday.Create(member.Id, form.Month, form.Day, form.Year, clock.UtcNow.Year) is { } birthday)
        {
            await birthdays.SaveAsync(birthday, HttpContext.RequestAborted);
            ProfileBanner("success", text["Profile_BirthdaySaved"].Value);
        }
        else
            ProfileBanner("error", text["Profile_BirthdayInvalid"].Value);
        return Redirect($"/profile/{guildId}#birthday");
    }

    private void ProfileBanner(string kind, string title)
    {
        TempData["ProfileKind"] = kind;
        TempData["ProfileTitle"] = title;
    }

    private BannerModel? TakeProfileBanner() =>
        TempData["ProfileTitle"] is string title ? new BannerModel(TempData["ProfileKind"] as string ?? "success", title) : null;
}
