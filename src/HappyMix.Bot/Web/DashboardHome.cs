using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Esports;
using HappyMix.Application.Events;
using HappyMix.Application.Guilds;
using HappyMix.Application.Watch;
using HappyMix.Bot.Services;
using HappyMix.Domain.Esports;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>
/// One of my groups on the Home page: who of it is in voice, its next event, what it watches, and links into the tabs
/// its page has (<see cref="HomePage.TabsOf"/>).
/// </summary>
public sealed record HomeGroup(Guid Id, string Name, int MemberCount, DateTimeOffset? ImageAt, IReadOnlyList<MemberProfile> InVoice,
    (Guid Id, string Title, DateTimeOffset Start)? NextEvent, WatchItem? Watching)
{
    /// <summary>Whether the group watches things: a series, films or anime tag, or anything on its watchlist.</summary>
    public bool Watches { get; init; }

    /// <summary>Whether it plays a game with stats (Dota 2, CS2 or League of Legends).</summary>
    public bool HasStats { get; init; }

    /// <summary>Whether it plays any game, so its Live tab has something to show.</summary>
    public bool HasGames { get; init; }
}

/// <summary>My Steam items' value on the Home page, in my currency, with the change since the day before.</summary>
public sealed record HomeInventory(bool Linked, string? Value, string? Change, bool Up);

/// <summary>
/// The server's Home page: first my groups (with shortcuts into each group's tabs), then the esports matches coming up,
/// then the rest: who's in voice, my next events, my coins and links to every other page.
/// </summary>
public sealed record HomePage(ulong GuildId, string GuildName, bool IsAdmin, IReadOnlyList<HomeGroup> Groups, IReadOnlyList<EsportsMatch> Matches,
    IReadOnlyList<MemberProfile> InVoice, IReadOnlyList<(Guid Id, string Title, DateTimeOffset Start)> Events, long? Coins, TimeZoneInfo Zone)
{
    public HomeInventory? Inventory { get; init; }

    /// <summary>The group's tabs that have something in them: no Watchlist for a group that doesn't watch, no Stats without a stats game.</summary>
    public static IEnumerable<(string Tab, string Icon, string Key)> TabsOf(HomeGroup group) => GroupTabs.Where(tab => tab.Tab switch
    {
        "watchlist" => group.Watches,
        "stats" => group.HasStats,
        "live" => group.HasGames,
        _ => true
    });

    /// <summary>The tabs of a group page, in its order, with their icon.</summary>
    public static readonly (string Tab, string Icon, string Key)[] GroupTabs =
    [
        ("overview", "overview", "Home_GroupOverview"), ("live", "live", "Home_GroupLive"), ("stats", "stats", "Home_GroupStats"),
        ("events", "events", "Home_GroupEvents"), ("votes", "votes", "Home_GroupVotes"), ("watchlist", "watch", "Home_GroupWatch"),
        ("games", "games", "Home_GroupGames"), ("availability", "availability", "Home_GroupAvailability")
    ];

    public static string Slug(Esport game) => EsportsPage.Games.FirstOrDefault(item => item.Game == game).Slug ?? EsportsPage.Games[0].Slug;
}

public sealed partial class DashboardController
{
    [HttpGet("/home/{guildId}")]
    public async Task<IActionResult> Home(ulong guildId)
    {
        if (await GetGroupActorAsync(guildId) is not ({ } actor, _, _) || await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        var now = DateTimeOffset.UtcNow;
        var zone = await GetGuildZoneAsync(guildId, cancel);
        var (profiles, _) = await memberDirectory.GetMembersAsync(guildId, cancel);
        var inVoice = discord.GetGuild(guildId)?.Users.Where(user => !user.IsBot && user.VoiceChannel is not null).Select(user => user.Id).ToHashSet() ?? [];
        MemberProfile Profile(ulong id) => profiles.TryGetValue(id, out var profile) ? profile : MemberProfile.Missing(id);

        static (Guid, string, DateTimeOffset)? Next(EventDetails details, DateTimeOffset now) =>
            details.Event.CanceledAt is null && details.Occurrences.Where(item => item.Status != OccurrenceStatus.Canceled && item.End > now)
                .OrderBy(item => item.Start).FirstOrDefault() is { } next ? (details.Event.Id, details.Event.Title, next.Start) : null;

        var images = await groupImages.StampsAsync(guildId, cancellationToken: cancel);
        var tags = (await sender.Send(new HappyMix.Application.Polls.GetGroupTagsQuery(guildId), cancel)).Value;
        var games = (await sender.Send(new GetGroupGamesQuery(guildId), cancel)).Value.ToLookup(game => game.GroupId);
        var groups = new List<HomeGroup>();
        var mine = await sender.Send(new GetVisibleGroupsQuery(actor, MembersOnly: true), cancel);
        foreach (var group in (mine.IsSuccess ? mine.Value : []).OrderBy(item => item.Name, StringComparer.CurrentCultureIgnoreCase))
        {
            var events = await sender.Send(new GetGroupEventsQuery(guildId, group.Id), cancel);
            var nextEvent = (events.IsSuccess ? events.Value : []).Select(item => Next(item, now)).OfType<(Guid, string, DateTimeOffset)>()
                .OrderBy(item => item.Item3).Cast<(Guid, string, DateTimeOffset)?>().FirstOrDefault();
            var watch = await sender.Send(new GetWatchlistQuery(actor, group.Id), cancel);
            var watching = (watch.IsSuccess ? watch.Value.Entries : []).Select(entry => entry.Item)
                .Where(item => item.Status is WatchStatus.Watching or WatchStatus.Planned).OrderBy(item => item.Status == WatchStatus.Watching ? 0 : 1)
                .ThenByDescending(item => item.UpdatedAt).FirstOrDefault();
            bool watchTag = tags.GetValueOrDefault(group.Id)?.Any(tag => tag is "series" or "films" or "anime") == true;
            groups.Add(new HomeGroup(group.Id, group.Name, group.Members.Length, images.TryGetValue(group.Id, out var at) ? at : null,
                group.Members.Where(inVoice.Contains).Select(Profile).ToArray(), nextEvent, watching)
            {
                Watches = watchTag || (watch.IsSuccess && watch.Value.Entries.Count > 0),
                HasStats = HappyMix.Application.Stats.GameStats.GamesOf(games[group.Id]).Count > 0,
                HasGames = games[group.Id].Any()
            });
        }

        var week = (await sender.Send(new GetEsportsWeekQuery(guildId, options.Value.TimeZoneId), cancel)).Value;
        var matches = week.Matches.Where(match => match.IsRunning || (match.IsScheduled && match.BeginAt > now.AddHours(-1)))
            .OrderBy(match => match.IsRunning ? 0 : 1).ThenBy(match => match.BeginAt).Take(6).ToArray();

        var memberEvents = await sender.Send(new GetMemberEventsQuery(guildId, member.Id), cancel);
        var myEvents = (memberEvents.IsSuccess ? memberEvents.Value.Events : []).Select(item => Next(item, now)).OfType<(Guid, string, DateTimeOffset)>()
            .OrderBy(item => item.Item3).Take(4).ToArray();

        long? coins = (await coinStore.GetSettingsAsync(guildId, cancel)).Enabled ? await coinStore.BalanceAsync(guildId, member.Id, cancel) : null;
        ViewData["NavGuildName"] = GuildName(guildId);
        return View("Home", new HomePage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, groups, matches,
            inVoice.Select(Profile).Where(profile => profile.InServer).OrderBy(profile => profile.DisplayName, StringComparer.CurrentCultureIgnoreCase).ToArray(),
            myEvents, coins, zone) { Inventory = await HomeInventoryAsync(member.Id, cancel) });
    }

    /// <summary>My items' value in my currency and its change since the day before; not linked when no Steam account counts.</summary>
    private async Task<HomeInventory?> HomeInventoryAsync(ulong memberId, CancellationToken cancel)
    {
        var result = await sender.Send(new HappyMix.Application.Inventory.GetInventoryQuery(memberId, memberId, ItemLanguage()), cancel);
        if (!result.IsSuccess || result.Value is not { } view)
            return null;
        if (view.Accounts.Count == 0)
            return new HomeInventory(false, null, null, false);
        var page = new InventoryPage(0, "", false, view, MemberProfile.Missing(memberId), memberId, "overview");
        var history = view.History.OrderBy(day => day.Day).ToArray();
        decimal? change = history.Length >= 2 ? history[^1].Cs2 + history[^1].Dota2 - history[^2].Cs2 - history[^2].Dota2 : null;
        return new HomeInventory(true, page.Money(view.Value.Total), change is { } delta and not 0 ? page.Delta(delta) : null, change > 0);
    }
}
