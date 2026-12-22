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
    public static readonly string[] Tabs = ["overview", "availability", "games", "birthdays"];
    public static readonly string[] Filters = ["want", "all"];
    public static readonly string[] Shows = ["all", "regulars", "online", "playing", "voice"];

    /// <summary>The Overview tab: everyone with their tier, titles and what they're doing now.</summary>
    public IReadOnlyList<MemberOverviewRow> Overview { get; init; } = [];

    public string Show { get; init; } = "all";

    public int Count(string show) => Overview.Count(row => row.Matches(show));
}

/// <summary>One member on the Members → Overview tab.</summary>
public sealed record MemberOverviewRow(MemberProfile Profile, bool Admin, HappyMix.Application.Activity.MemberTier Tier, IReadOnlyList<TitleBadge> Titles,
    string? Game, DateTimeOffset? GameSince, string? Voice, Discord.UserStatus Status, HappyMix.Application.Abstractions.Activity.LastVoice? LastVoice = null)
{
    public bool Online => Status is not (Discord.UserStatus.Offline or Discord.UserStatus.Invisible);

    public bool Matches(string show) => show switch
    {
        "regulars" => Tier == HappyMix.Application.Activity.MemberTier.Regular,
        "online" => Online,
        "playing" => Game is not null,
        "voice" => Voice is not null,
        _ => true
    };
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
    int AllGames, int WeeklyQuiet, int DateQuiet, DateTimeOffset? QuietUntil, IReadOnlyList<ProfileGroup> Groups, BannerModel? Banner)
{
    /// <summary>The member's weekly titles and all-time leads.</summary>
    public IReadOnlyList<TitleBadge> Titles { get; init; } = [];

    /// <summary>The part of <see cref="VoiceSeconds"/> spent muted.</summary>
    public long MutedSeconds { get; init; }

    /// <summary>The linked accounts, the primary one first; empty when the member has no alternate.</summary>
    public IReadOnlyList<ulong> Linked { get; init; } = [];

    /// <summary>Names and pictures of the server's members, for <see cref="Linked"/>.</summary>
    public MemberNames? Names { get; init; }

    /// <summary>Steam profile names and pictures, by SteamID64 (empty when Steam can't be asked).</summary>
    public IReadOnlyDictionary<string, SteamPersona> Personas { get; init; } = new Dictionary<string, SteamPersona>();

    /// <summary>How many days before other members' birthdays a message comes; null when off.</summary>
    public IReadOnlyList<int> BirthdayAlerts { get; init; } = [];

    /// <summary>The main Steam account's name and picture, for the header.</summary>
    public SteamPersona? MainPersona => Steam.OrderByDescending(account => account.IsMain)
        .Select(account => Personas.GetValueOrDefault(account.SteamId)).FirstOrDefault(persona => persona is not null);

    /// <summary>Place among members with any activity of that kind in the period (1 = most), or null without any.</summary>
    public static int? Rank(IEnumerable<long> others, long mine) => mine <= 0 ? null : others.Count(value => value > mine) + 1;
}

/// <summary>The birthday form on the Profile page.</summary>
/// <summary>A group on the Profile page: picture, name, description, tags and size.</summary>
public sealed record ProfileGroup(Guid Id, string Name, string? Description, IReadOnlyList<string> Tags, int Members, DateTimeOffset? ImageAt);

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
        tab = MembersPage.Tabs.Contains(tab) ? tab! : "overview";
        var membership = Memberships.Of(HttpContext) ?? HappyMix.Application.Activity.Membership.Empty(guildId);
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
        IReadOnlyList<MemberOverviewRow> overview = [];
        if (tab == "availability")
        {
            var data = (await sender.Send(new GetMembersAvailabilityQuery(guildId, ids, SelectedAvailabilityDate(zone), options.Value.TimeZoneId,
                IncludeMonth: true), cancel)).Value;
            bool admin = member.GuildPermissions.Administrator;
            board = new MembersBoardModel(data, names, member.Id, DayUrl: day => $"/members/{guildId}?tab=availability&date={day:yyyy-MM-dd}",
                Events: await LoadBoardEventsAsync(guildId, member.Id, data.Rows.Select(row => row.UserId), data.Date, data.TimeZone))
            {
                // Administrators open anyone's heat map; everyone else only the ones shown on the board (consistent patterns).
                VoiceUrl = row => admin || row.Ranges.Any(range => range.Source == HappyMix.Application.Guilds.AvailabilitySource.Voice)
                    ? $"/availability/{guildId}/voice/{row.UserId}" : null
            };
        }
        else if (tab == "games")
            gameRows = MemberGames(await games.ListForAsync(ids), names, filter, q, membership);
        else if (tab == "overview")
            overview = await OverviewAsync(guildId, people, membership, cancel);
        else
            birthdayRows = (await birthdays.ListForAsync(ids, cancel))
                .Select(birthday => (birthday, next: birthday.Next(today)))
                .Select(item => new BirthdayRow(names.Get(item.birthday.UserId), item.birthday, item.next, item.next.DayNumber - today.DayNumber))
                .OrderBy(row => row.InDays).ThenBy(row => row.Member.DisplayName, StringComparer.CurrentCultureIgnoreCase).ToArray();

        ViewData["NavGuildName"] = GuildName(guildId);
        return View("Members", new MembersPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, tab, people.Length, board,
            gameRows, filter, q, birthdayRows, today)
        {
            Overview = overview,
            Show = MembersPage.Shows.Contains(Request.Query["show"].ToString()) ? Request.Query["show"].ToString() : "all"
        });
    }

    /// <summary>
    /// Everyone on the server for the Overview tab: regulars first when the server wants that, then whoever is online, then by name.
    /// </summary>
    private async Task<IReadOnlyList<MemberOverviewRow>> OverviewAsync(ulong guildId, MemberProfile[] people,
        HappyMix.Application.Activity.Membership membership, CancellationToken cancel)
    {
        var guild = discord.GetGuild(guildId);
        var playing = (await HttpContext.RequestServices.GetRequiredService<HappyMix.Application.Abstractions.Live.IPlayTimelineStore>()
            .ListNowAsync(people.Select(profile => profile.Id).ToArray())).ToDictionary(item => item.UserId);
        var ranked = people.Where(profile => !membership.Temporary.Contains(profile.Id)).Select(profile => profile.Id).ToArray();
        var board = (await sender.Send(new HappyMix.Application.Activity.GetLeaderboardQuery(guildId, ranked, options.Value.TimeZoneId), cancel)).Value;
        var titles = (await sender.Send(new HappyMix.Application.Activity.GetMemberTitlesQuery(guildId, null), cancel)).Value;
        var lastVoice = await HttpContext.RequestServices.GetRequiredService<HappyMix.Application.Abstractions.Activity.IActivityStore>().LastVoiceAsync(guildId, cancel);
        var rows = people.Select(profile =>
        {
            var user = guild?.GetUser(profile.Id);
            var game = playing.GetValueOrDefault(profile.Id);
            return new MemberOverviewRow(profile, user?.GuildPermissions.Administrator == true || guild?.OwnerId == profile.Id, membership.Tier(profile.Id),
                Titles(board, titles, profile.Id), game?.Game, game?.Started, user?.VoiceChannel?.Name, user?.Status ?? Discord.UserStatus.Offline,
                lastVoice.GetValueOrDefault(profile.Id));
        });
        return membership.Order(rows.OrderBy(row => row.Online ? 0 : 1).ThenBy(row => row.Profile.DisplayName, StringComparer.CurrentCultureIgnoreCase),
            row => row.Profile.Id).ToArray();
    }

    /// <summary>The availability board's old address on the Availability page.</summary>
    internal static string MembersAvailabilityUrl(ulong guildId, string? date) =>
        $"/members/{guildId}?tab=availability" + (DateOnly.TryParseExact(date, "yyyy-MM-dd", out _) ? "&date=" + date : "");

    /// <summary>Games on members' lists, one row per game, most wanted first. Won't-play-only games show with "all".</summary>
    public static IReadOnlyList<MemberGameRow> MemberGames(IEnumerable<PlayerGame> games, MemberNames names, string filter, string? search,
        HappyMix.Application.Activity.Membership? membership = null)
    {
        var rows = games.GroupBy(game => game.Key, StringComparer.OrdinalIgnoreCase).Select(group =>
        {
            MemberProfile[] Who(GamePreference preference) => group.Where(game => game.Preference == preference).Select(game => game.UserId).Distinct()
                .Select(names.Get).OrderBy(profile => membership?.Rank(profile.Id) ?? 1).ThenBy(profile => profile.DisplayName, StringComparer.CurrentCultureIgnoreCase).ToArray();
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
    public async Task<IActionResult> Profile(ulong guildId, string? range, [FromServices] IBirthdayStore birthdays, [FromServices] IPlayerGameStore games, [FromServices] ISteamDirectory steam,
        [FromServices] IActivityStore activity, [FromServices] NewcomerWatcher newcomers)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        var guild = discord.GetGuild(guildId);
        range = ActivityPage.Ranges.Contains(range) ? range! : "30d";
        var since = ActivityPage.Since(range, clock.UtcNow);
        var (profiles, available) = await memberDirectory.GetMembersAsync(guildId, cancel);
        var names = new MemberNames(profiles, available);
        var me = names.Get(member.Id) is { InServer: true } known ? known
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
            ? visible.Value.OrderBy(group => group.Name, StringComparer.CurrentCultureIgnoreCase).ToArray()
            : [];
        var tags = groups.Length == 0 ? new Dictionary<Guid, string[]>()
            : (await sender.Send(new HappyMix.Application.Polls.GetGroupTagsQuery(guildId), cancel)).Value;
        var stamps = groups.Length == 0 ? new Dictionary<Guid, DateTimeOffset>() : await groupImages.StampsAsync(guildId, cancellationToken: cancel);
        var steamAccounts = await games.ListSteamAsync(member.Id);
        var links = await sender.Send(new GetLinkedAccountsQuery(guildId, member.Id), cancel) is { IsSuccess: true, Value: var linkView }
            && linkView.Alternates.Length > 0
            ? linkView.Alternates.Select(link => link.AlternateId).Prepend(linkView.PrimaryId).ToArray()
            : [];

        ViewData["NavGuildName"] = GuildName(guildId);
        return View("Profile", new ProfilePage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, me,
            await birthdays.GetAsync(member.Id, cancel), clock.UtcNow.Year, range,
            mine?.VoiceSeconds ?? 0, mine?.Messages ?? 0, mine?.LastSeen,
            ProfilePage.Rank(everyone.Select(total => total.VoiceSeconds), mine?.VoiceSeconds ?? 0),
            ProfilePage.Rank(everyone.Select(total => (long)total.Messages), mine?.Messages ?? 0),
            everyone.Count, days, channels, await activity.TrackingSinceAsync(guildId, cancel),
            steamAccounts, (await sender.Send(new HappyMix.Application.Stats.GetMyStatsQuery(member.Id), cancel)).Value.Shares,
            myGames.Count(game => game.Preference == GamePreference.Want), myGames.Count,
            quiet.Schedule.Weekly.Count, quiet.Schedule.Dates.Count(dates => dates.End > clock.UtcNow), quiet.QuietUntil,
            groups.Select(group => new ProfileGroup(group.Id, group.Name, group.Description, tags.GetValueOrDefault(group.Id) ?? [], group.Members.Append(group.OrganizerId).Distinct().Count(),
                stamps.TryGetValue(group.Id, out var at) ? at : null)).ToArray(), TakeProfileBanner())
        {
            Personas = await steam.GetPersonasAsync(steamAccounts.Select(account => account.SteamId).ToArray(), cancel),
            BirthdayAlerts = await birthdays.GetAlertsAsync(guildId, member.Id, cancel),
            MutedSeconds = mine?.MutedSeconds ?? 0,
            Titles = await MemberTitlesAsync(guildId, member.Id, newcomers, cancel),
            Linked = links,
            Names = names,
        });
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

    /// <summary>When to get a DM about other members' birthdays in this server: ticked quick picks and typed day counts, or none.</summary>
    [HttpPost("/profile/{guildId}/birthday-alerts")]
    public async Task<IActionResult> SaveBirthdayAlerts(ulong guildId, int[]? daysBefore, string? customDays, [FromServices] IBirthdayStore birthdays)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (BirthdayAlert.Parse(daysBefore, customDays) is not { } days)
        {
            ProfileBanner("error", text["Profile_AlertsInvalid", BirthdayAlert.MaxDays, BirthdayAlert.MaxTimes].Value);
            return Redirect($"/profile/{guildId}#birthday");
        }
        await birthdays.SetAlertsAsync(guildId, member.Id, days, HttpContext.RequestAborted);
        ProfileBanner("success", text[days.Count == 0 ? "Profile_AlertsOff" : "Profile_AlertsOn"].Value);
        return Redirect($"/profile/{guildId}#birthday");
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
