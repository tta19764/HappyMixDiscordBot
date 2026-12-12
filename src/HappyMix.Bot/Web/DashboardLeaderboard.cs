using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Activity;
using HappyMix.Application.Guilds;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>Stats → Leaderboard: this week's and all-time leaders, and one category's full ranking for a period.</summary>
public sealed record LeaderboardPage(ulong GuildId, string GuildName, bool CanConfigure, Leaderboard Data, MemberNames Names, ulong Me,
    LeaderboardKind Board, bool Week)
{
    public static readonly string[] Boards = ["voice", "messages", "games", "dota"];

    public static string Slug(LeaderboardKind kind) => Boards[(int)kind];

    public static LeaderboardKind Parse(string? board) => Array.IndexOf(Boards, board) is var index and >= 0 ? (LeaderboardKind)index : LeaderboardKind.Voice;

    /// <summary>A score as text: hours and minutes, a message count, or a winrate with its matches.</summary>
    public static string Value(LeaderboardKind kind, double score, int matches, Func<string, object[], string> text) => kind switch
    {
        LeaderboardKind.Voice or LeaderboardKind.Games => Duration((long)score, text),
        LeaderboardKind.Messages => ((long)score).ToString("N0", System.Globalization.CultureInfo.CurrentCulture),
        _ => text("Lb_Winrate", [score.ToString("0", System.Globalization.CultureInfo.CurrentCulture), matches])
    };

    public static string Value(LeaderboardKind kind, LeaderboardEntry entry, Func<string, object[], string> text) =>
        Value(kind, entry.Score, entry.Matches, text);

    /// <summary>A stored title value ("seconds", "messages" or "winrate/matches") as text.</summary>
    public static string Value(LeaderboardKind kind, string stored, Func<string, object[], string> text)
    {
        var parts = stored.Split('/');
        double score = double.TryParse(parts[0], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out double value) ? value : 0;
        int matches = parts.Length > 1 && int.TryParse(parts[1], System.Globalization.CultureInfo.InvariantCulture, out int count) ? count : 0;
        return Value(kind, score, matches, text);
    }

    public static string Duration(long seconds, Func<string, object[], string> text) => seconds < 3600
        ? text("Activity_Minutes", [Math.Max(1, seconds / 60)])
        : text("Activity_Hours", [seconds / 3600, seconds % 3600 / 60]);

    /// <summary>A member's place in a ranking (1-based), or 0 when they aren't on it.</summary>
    public static int Place(IReadOnlyList<LeaderboardEntry> ranking, ulong userId)
    {
        for (int index = 0; index < ranking.Count; index++)
            if (ranking[index].UserId == userId)
                return index + 1;
        return 0;
    }

    public static string TitleKey(TitleBadge badge) => $"Title_{badge.Kind}_{(badge.AllTime ? "all" : "week")}";

    public static string Icon(LeaderboardKind kind) => kind switch
    {
        LeaderboardKind.Voice => "voice",
        LeaderboardKind.Messages => "hash",
        LeaderboardKind.Games => "games",
        _ => "bolt"
    };
}

/// <summary>A title shown on a card or profile: a weekly one (how often, last week) or an all-time lead held now.</summary>
public sealed record TitleBadge(LeaderboardKind Kind, bool AllTime, int Times, DateOnly? LastWeek, string? Value);

/// <summary>When a member is free: now (until when), later today or tomorrow (from when), not today, or nothing saved.</summary>
public enum FreeState { NoData, FreeNow, Later, NotToday }

/// <summary>What the member card and a member's page show about someone right now.</summary>
public sealed record MemberNow(ulong GuildId, MemberProfile Profile, bool Admin, bool IsMe, FreeState Free, TimeOnly? FreeAt, bool FreeTomorrow,
    string? Game, DateTimeOffset? GameSince, string? VoiceChannel, IReadOnlyList<TitleBadge> Titles,
    HappyMix.Application.Abstractions.Activity.LastVoice? LastVoice = null)
{
    public string ProfileUrl => IsMe ? $"/profile/{GuildId}" : $"/members/{GuildId}/{Profile.Id}";
}

/// <summary>Another member's page: the card's facts, their titles and their places on the leaderboard.</summary>
public sealed record MemberPage(ulong GuildId, string GuildName, bool CanConfigure, MemberNow Now, Leaderboard Board);

public sealed partial class DashboardController
{
    [HttpGet("/leaderboard/{guildId}")]
    public async Task<IActionResult> LeaderboardView(ulong guildId, string? board, string? period, [FromServices] NewcomerWatcher newcomers)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        var (names, people) = await LeaderboardPeopleAsync(guildId, newcomers, cancel);
        var data = (await sender.Send(new GetLeaderboardQuery(guildId, people, options.Value.TimeZoneId), cancel)).Value;
        ViewData["NavGuildName"] = GuildName(guildId);
        return View("Leaderboard", new LeaderboardPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, data, names, member.Id,
            LeaderboardPage.Parse(board), period != "all"));
    }

    /// <summary>The member card: a small window opened from a member's picture or name.</summary>
    [HttpGet("/members/{guildId}/{userId}/card")]
    public async Task<IActionResult> MemberCard(ulong guildId, ulong userId, [FromServices] NewcomerWatcher newcomers)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (await MemberNowAsync(guildId, userId, member.Id, newcomers, HttpContext.RequestAborted) is not ({ } now, _))
            return NotFound();
        Response.Headers.CacheControl = "no-store";
        ViewData["CanMarkRegular"] = member.GuildPermissions.Administrator;
        return PartialView("_MemberCard", now);
    }

    /// <summary>Another member's page; one's own is the profile.</summary>
    [HttpGet("/members/{guildId}/{userId}")]
    public async Task<IActionResult> MemberView(ulong guildId, ulong userId, [FromServices] NewcomerWatcher newcomers)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (userId == member.Id)
            return Redirect($"/profile/{guildId}");
        RememberServer(guildId);
        if (await MemberNowAsync(guildId, userId, member.Id, newcomers, HttpContext.RequestAborted) is not ({ } now, { } board))
            return NotFound();
        ViewData["NavGuildName"] = GuildName(guildId);
        return View("Member", new MemberPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, now, board));
    }

    private async Task<IReadOnlyList<TitleBadge>> MemberTitlesAsync(ulong guildId, ulong userId, NewcomerWatcher newcomers, CancellationToken cancel)
    {
        var (_, people) = await LeaderboardPeopleAsync(guildId, newcomers, cancel);
        var board = (await sender.Send(new GetLeaderboardQuery(guildId, people, options.Value.TimeZoneId), cancel)).Value;
        return Titles(board, (await sender.Send(new GetMemberTitlesQuery(guildId, userId), cancel)).Value, userId);
    }

    /// <summary>The server's people for the leaderboard: no bots, no temporary members.</summary>
    private async Task<(MemberNames Names, ulong[] People)> LeaderboardPeopleAsync(ulong guildId, NewcomerWatcher newcomers, CancellationToken cancel)
    {
        var (profiles, available) = await memberDirectory.GetMembersAsync(guildId, cancel);
        var people = profiles.Values.Where(profile => !profile.IsBot && profile.InServer && !newcomers.IsTemporary(guildId, profile.Id))
            .Select(profile => profile.Id).ToArray();
        return (new MemberNames(profiles, available), people);
    }

    private async Task<(MemberNow? Now, Leaderboard? Board)> MemberNowAsync(ulong guildId, ulong userId, ulong viewerId, NewcomerWatcher newcomers,
        CancellationToken cancel)
    {
        var (names, people) = await LeaderboardPeopleAsync(guildId, newcomers, cancel);
        if (names.Get(userId) is not { InServer: true, IsBot: false } profile)
            return (null, null);
        var user = discord.GetGuild(guildId)?.GetUser(userId);
        var board = (await sender.Send(new GetLeaderboardQuery(guildId, people, options.Value.TimeZoneId), cancel)).Value;
        var titles = (await sender.Send(new GetMemberTitlesQuery(guildId, userId), cancel)).Value;

        // Free: today's ranges in the server's zone, else the first one tomorrow.
        var (free, freeAt, tomorrow) = (FreeState.NoData, (TimeOnly?)null, false);
        var today = (await sender.Send(new GetMembersAvailabilityQuery(guildId, [userId], null, options.Value.TimeZoneId), cancel)).Value;
        var zone = LocalTimes.FindZone(today.TimeZone) ?? TimeZoneInfo.Utc;
        double hour = TimeZoneInfo.ConvertTime(clock.UtcNow, zone).TimeOfDay.TotalHours;
        var ranges = today.Rows.FirstOrDefault()?.Ranges.Where(range => !range.Tentative).ToArray() ?? [];
        if (ranges.FirstOrDefault(range => GroupAvailabilityBoard.StartHours(range) <= hour && GroupAvailabilityBoard.EndHours(range) > hour) is { } current)
            (free, freeAt) = (FreeState.FreeNow, GroupAvailabilityBoard.EndHours(current) >= 24 ? null : current.End);
        else if (ranges.Where(range => GroupAvailabilityBoard.StartHours(range) > hour).MinBy(GroupAvailabilityBoard.StartHours) is { } later)
            (free, freeAt) = (FreeState.Later, later.Start);
        else
        {
            var next = (await sender.Send(new GetMembersAvailabilityQuery(guildId, [userId], today.Today.AddDays(1), options.Value.TimeZoneId), cancel)).Value;
            if (next.Rows.FirstOrDefault()?.Ranges.Where(range => !range.Tentative).MinBy(GroupAvailabilityBoard.StartHours) is { } first)
                (free, freeAt, tomorrow) = (FreeState.Later, first.AllDay ? TimeOnly.MinValue : first.Start, true);
            else if (today.Rows.FirstOrDefault()?.HasData == true || next.Rows.FirstOrDefault()?.HasData == true)
                free = FreeState.NotToday;
        }

        // The merged Steam + Discord game; nothing for someone who chose not to show what they play.
        var playing = await HttpContext.RequestServices.GetRequiredService<HappyMix.Application.Abstractions.Live.IPlayTimelineStore>().GetNowAsync(userId);
        var now = new MemberNow(guildId, profile, user?.GuildPermissions.Administrator == true, userId == viewerId, free, freeAt, tomorrow,
            playing?.Game, playing?.Started, user?.VoiceChannel?.Name, Titles(board, titles, userId),
            user?.VoiceChannel is null ? (await HttpContext.RequestServices.GetRequiredService<HappyMix.Application.Abstractions.Activity.IActivityStore>()
                .LastVoiceAsync(guildId, cancel)).GetValueOrDefault(userId) : null);
        return (now, board);
    }

    /// <summary>
    /// A member's titles: all-time leads first, then each weekly title with how often it was won. Only a title from the last
    /// two weeks counts as "current" (<see cref="TitleBadge.LastWeek"/> is then this or last week).
    /// </summary>
    internal static IReadOnlyList<TitleBadge> Titles(Leaderboard board, IReadOnlyList<MemberTitle> titles, ulong userId)
    {
        var list = board.AllTimeLeads(userId).Select(kind => new TitleBadge(kind, true, 1, null, null)).ToList();
        foreach (var group in titles.Where(title => title.UserId == userId).GroupBy(title => title.Kind))
            if (Enum.TryParse<LeaderboardKind>(group.Key, out var kind))
            {
                var last = group.MaxBy(title => title.WeekStart)!;
                list.Add(new TitleBadge(kind, false, group.Count(), last.WeekStart, last.Value));
            }
        return list;
    }
}
