using Discord.WebSocket;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Application.Abstractions.Utility;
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

/// <summary>One line of the settings summary, linking to where it's changed.</summary>
public sealed record SettingLine(string Label, string Value, string Href, bool Set = true);

/// <summary>Your profile in a server: birthday, links to your own settings, and a short summary of the server and HappyMix.</summary>
public sealed record ProfilePage(ulong GuildId, string GuildName, bool IsAdmin, MemberProfile Me, Birthday? Birthday, int ThisYear,
    int WantGames, int AllGames, int Members, int TextChannels, int VoiceChannels, int Groups, string? Version, DateTimeOffset? BotJoined,
    DateTimeOffset? TrackingSince, long Voice30, int Messages30, int Active30, IReadOnlyList<SettingLine> Settings, BannerModel? Banner);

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
    public async Task<IActionResult> Profile(ulong guildId, [FromServices] IBirthdayStore birthdays, [FromServices] IPlayerGameStore games,
        [FromServices] IActivityStore activity, [FromServices] IUtilityStore utility, [FromServices] IWebHostEnvironment environment)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        var guild = discord.GetGuild(guildId);
        bool admin = member.GuildPermissions.Administrator;
        var (profiles, available) = await memberDirectory.GetMembersAsync(guildId, cancel);
        var me = new MemberNames(profiles, available).Get(member.Id) is { InServer: true } known ? known
            : new MemberProfile(member.Id, member.DisplayName, member.Username, member.GetDisplayAvatarUrl(), true, false);
        var myGames = await games.ListAsync(member.Id);
        var since = clock.UtcNow.AddDays(-30);
        var totals = await activity.MembersAsync(guildId, since, cancel);
        var saved = (await sender.Send(new GetGuildSettingsQuery(guildId), cancel)).Value;
        int groupCount = await GetGroupActorAsync(guildId) is ({ } actor, _, _)
            && await sender.Send(new GetVisibleGroupsQuery(actor, MembersOnly: false), cancel) is { IsSuccess: true } visible ? visible.Value.Length : 0;
        var lines = admin ? SettingLines(guildId, guild, saved, (await utility.ChannelsAsync(guildId, cancel)).Count) : [];

        ViewData["NavGuildName"] = GuildName(guildId);
        return View("Profile", new ProfilePage(guildId, GuildName(guildId), admin, me, await birthdays.GetAsync(member.Id, cancel), clock.UtcNow.Year,
            myGames.Count(game => game.Preference == GamePreference.Want), myGames.Count,
            guild?.MemberCount ?? profiles.Count, guild?.TextChannels.Count(channel => channel is not SocketVoiceChannel and not SocketThreadChannel) ?? 0,
            guild?.VoiceChannels.Count ?? 0, groupCount, LatestRelease(environment), guild?.CurrentUser?.JoinedAt,
            await activity.TrackingSinceAsync(guildId, cancel), totals.Sum(total => total.VoiceSeconds), totals.Sum(total => total.Messages),
            totals.Count(total => total.VoiceSeconds > 0 || total.Messages > 0), lines, TakeProfileBanner()));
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

    /// <summary>The newest release notes file shipped with the bot ("v0.1.20"), as its version.</summary>
    private static string? LatestRelease(IWebHostEnvironment environment)
    {
        string folder = Path.Combine(environment.ContentRootPath, "Releases");
        if (!Directory.Exists(folder))
            return null;
        return Directory.GetFiles(folder, "v*.json").Select(Path.GetFileNameWithoutExtension).OfType<string>()
            .Select(name => (name, version: Version.TryParse(name[1..], out var parsed) ? parsed : null)).Where(item => item.version is not null)
            .OrderByDescending(item => item.version).Select(item => item.name).FirstOrDefault();
    }

    /// <summary>What an administrator set up, each line linking to the dashboard area that changes it.</summary>
    private List<SettingLine> SettingLines(ulong guildId, SocketGuild? guild, GuildSettings? saved, int utilityChannels)
    {
        string Channel(ulong? id) => id is { } value && value != 0 ? "#" + (guild?.GetChannel(value)?.Name ?? value.ToString(System.Globalization.CultureInfo.InvariantCulture)) : "";
        string none = text["Profile_NotSet"].Value, on = text["Profile_On"].Value, off = text["Profile_Off"].Value;
        var prefs = saved?.Preferences ?? GuildEsportsPreferences.Default;
        string settings = $"/settings/{guildId}";
        var lines = new List<SettingLine>
        {
            new(text["Profile_Set_Channel"].Value, Channel(saved?.ChannelId) is { Length: > 0 } main ? main : none, settings + "#defaults", saved?.ChannelId is > 0),
            new(text["Profile_Set_TimeZone"].Value, saved?.TimeZoneId ?? options.Value.TimeZoneId, settings + "#defaults"),
            new(text["Profile_Set_Reminder"].Value, text["Activity_Minutes", prefs.ReminderMinutes].Value, settings + "#defaults"),
            new(text["Profile_Set_Organizers"].Value, prefs.OrganizerRoleIds is { Length: > 0 } roles
                ? string.Join(", ", roles.Select(id => "@" + (guild?.GetRole(id)?.Name ?? "?"))) : text["Profile_Everyone"].Value, settings + "#OrganizerRoles"),
            new("Counter-Strike 2", Esports(prefs.CounterStrikeTeamIds?.Length ?? 0, Channel(prefs.CounterStrikeChannelId), none), settings + "#routes",
                prefs.CounterStrikeTeamIds is { Length: > 0 }),
            new("Dota 2", Esports(prefs.Dota2TeamIds?.Length ?? 0, Channel(prefs.Dota2ChannelId), none), settings + "#routes", prefs.Dota2TeamIds is { Length: > 0 }),
            new(text["Profile_Set_Weekly"].Value, prefs.WeeklyPost
                ? $"{on} · {System.Globalization.CultureInfo.CurrentCulture.DateTimeFormat.GetDayName(prefs.WeekStart)} {prefs.WeeklyHour:00}:00 {Channel(prefs.WeeklyChannelId)}".TrimEnd()
                : off, settings + "#esports-week", prefs.WeeklyPost),
            new(text["Profile_Set_Utility"].Value, utilityChannels > 0 ? text["Profile_Channels", utilityChannels].Value : none,
                $"/game-features/{guildId}/cs2/utility", utilityChannels > 0),
            new(text["Activity_Title"].Value, text["Profile_SeeStats"].Value, $"/activity/{guildId}"),
            new(text["Linked_accounts"].Value, text["Manage_links"].Value, $"/links/{guildId}/admin"),
            new(text["Logs_Title"].Value, text["Profile_SeeLogs"].Value, $"/logs/{guildId}"),
        };
        return lines;
    }

    private string Esports(int teams, string channel, string none) =>
        teams == 0 ? none : text["Profile_Teams", teams].Value + (channel.Length > 0 ? " · " + channel : "");
}
