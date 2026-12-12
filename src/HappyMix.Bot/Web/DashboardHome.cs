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

/// <summary>One of my groups on the Home page: who of it is in voice, its next event, what it watches, and links into its tabs.</summary>
public sealed record HomeGroup(Guid Id, string Name, int MemberCount, DateTimeOffset? ImageAt, IReadOnlyList<MemberProfile> InVoice,
    (Guid Id, string Title, DateTimeOffset Start)? NextEvent, WatchItem? Watching);

/// <summary>
/// The server's Home page: first my groups (with shortcuts into each group's tabs), then the esports matches coming up,
/// then the rest: who's in voice, my next events, my coins and links to every other page.
/// </summary>
public sealed record HomePage(ulong GuildId, string GuildName, bool IsAdmin, IReadOnlyList<HomeGroup> Groups, IReadOnlyList<EsportsMatch> Matches,
    IReadOnlyList<MemberProfile> InVoice, IReadOnlyList<(Guid Id, string Title, DateTimeOffset Start)> Events, long? Coins, TimeZoneInfo Zone)
{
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

        var images = await groupImages.StampsAsync(guildId, cancel);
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
            groups.Add(new HomeGroup(group.Id, group.Name, group.Members.Length, images.TryGetValue(group.Id, out var at) ? at : null,
                group.Members.Where(inVoice.Contains).Select(Profile).ToArray(), nextEvent, watching));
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
            myEvents, coins, zone));
    }
}
