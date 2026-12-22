using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Activity;
using HappyMix.Application.Guilds;
using HappyMix.Application.Stats;
using HappyMix.Application.Watch;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="Year">Only the person themselves gets it.</param>
/// <param name="Next">The next one, today included.</param>
public sealed record ProfileBirthday(int Month, int Day, int? Year, DateOnly Next, int InDays)
{
    internal static ProfileBirthday Of(Birthday birthday, DateOnly today, bool mine)
    {
        var next = birthday.Next(today);
        return new ProfileBirthday(birthday.Month, birthday.Day, mine ? birthday.Year : null, next, next.DayNumber - today.DayNumber);
    }
}

public sealed record ProfileSteam(string Name, string? Label, string Url, string? AvatarUrl, bool IsMain, bool Verified);

/// <param name="BirthdayAlerts">How many days before other members' birthdays a message comes; empty when off.</param>
/// <param name="WatchlistId">One's own watch list is read and changed like a group's, under this id.</param>
/// <param name="EpisodeNotices">How new episodes of that list are told.</param>
public sealed record MyProfile(IReadOnlyList<int> BirthdayAlerts, Guid WatchlistId, PersonalEpisodeMode EpisodeNotices, IReadOnlyList<ProfileSteam> Steam,
    bool SharesStats, int WantedGames, int Games);

/// <param name="Score">Seconds, messages or a winrate in percent.</param>
/// <param name="Matches">How many matches are behind a winrate.</param>
public sealed record ProfilePlace(int Place, double Score, int Matches);

public sealed record ProfileRanking(LeaderboardKind Kind, ProfilePlace? Week, ProfilePlace? AllTime);

/// <summary>What the profile page adds to the mini profile.</summary>
/// <param name="Rankings">Places on the leaderboard; only the categories with one.</param>
/// <param name="Mine">Set on one's own page.</param>
public sealed record MemberProfilePage(ulong UserId, ProfileBirthday? Birthday, IReadOnlyList<ProfileRanking> Rankings, MyProfile? Mine);

public sealed record MyChannel(string Name, bool Voice, long VoiceSeconds, int Messages);

/// <param name="VoicePlace">Place among the server's members in this period; null without any time.</param>
/// <param name="Channels">The most used ones that the person can still see.</param>
public sealed record MyActivity(DateTimeOffset? TrackingSince, long VoiceSeconds, long MutedSeconds, int Messages, DateTimeOffset? LastSeen, int? VoicePlace, int? MessagePlace,
    IReadOnlyList<ActivityDay> Days, IReadOnlyList<MyChannel> Channels);

public sealed record BirthdayInput(int Month, int Day, int? Year);

public sealed record BirthdayAlertsInput([Required, MaxLength(BirthdayAlert.MaxTimes)] IReadOnlyList<int> Days);

public sealed record EpisodeNoticesInput(PersonalEpisodeMode Mode);

/// <summary>A member's profile page, and what everyone keeps about themselves there.</summary>
[Route("api/v1/servers/{guildId}")]
[ServerMember]
public sealed class ProfileController(ISender sender, IDashboardDiscord discord, IBirthdayStore birthdays, IPlayerGameStore games, ISteamDirectory steam, IWatchStore watch,
    IActivityStore activity, TimeProvider clock) : ApiController
{
    private const int ChannelsShown = 8;

    [HttpGet("members/{memberId}/profile", Name = "getMemberProfile")]
    public async Task<ActionResult<MemberProfilePage>> Get(ulong guildId, ulong memberId, CancellationToken cancellationToken)
    {
        if ((await discord.PeopleAsync(guildId, cancellationToken)).GetValueOrDefault(memberId) is not { InServer: true, IsBot: false })
            return ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status404NotFound, "no-such-member");
        bool mine = memberId == UserId;
        ProfileBirthday? birthday = null;
        if (await birthdays.GetAsync(memberId, cancellationToken) is { } saved)
        {
            string zone = (await sender.Send(new GetGuildSettingsQuery(guildId), cancellationToken)).Value?.TimeZoneId ?? Host.DefaultTimeZone;
            var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), LocalTimes.FindZone(zone) ?? TimeZoneInfo.Utc).DateTime);
            birthday = ProfileBirthday.Of(saved, today, mine);
        }
        return new MemberProfilePage(memberId, birthday, await RankingsAsync(guildId, memberId, cancellationToken), mine ? await MineAsync(guildId, cancellationToken) : null);
    }

    /// <summary>One's own time in voice and messages.</summary>
    /// <param name="guildId">The server.</param>
    /// <param name="days">How many days back; without it everything since counting began, with the last 90 days by day.</param>
    /// <param name="cancellationToken">Stops the read.</param>
    [HttpGet("me/activity", Name = "getMyActivity")]
    public async Task<ActionResult<MyActivity>> Activity(ulong guildId, [Range(1, 365)] int? days, CancellationToken cancellationToken)
    {
        // Activity is kept by day (UTC); today is the last of them.
        var today = new DateTimeOffset(clock.GetUtcNow().UtcDateTime.Date, TimeSpan.Zero);
        DateTimeOffset? since = days is { } count ? today.AddDays(1 - count) : null;
        var people = await discord.RankedPeopleAsync(guildId, cancellationToken);
        var everyone = (await activity.MembersAsync(guildId, since, cancellationToken)).Where(total => total.Id == UserId || people.Contains(total.Id)).ToArray();
        var mine = everyone.FirstOrDefault(total => total.Id == UserId) ?? new ActivityTotal(UserId, 0, 0, null);
        int? Place(Func<ActivityTotal, long> of) => of(mine) > 0 && people.Contains(UserId) ? everyone.Count(total => of(total) > of(mine)) + 1 : null;
        var names = (await discord.ChannelsAsync(guildId, UserId, cancellationToken)).ToDictionary(channel => channel.Id);
        var channels = (await activity.MemberChannelsAsync(guildId, UserId, since, cancellationToken)).Where(total => names.ContainsKey(total.Id))
            .Select(total => new MyChannel(names[total.Id].Name, names[total.Id].Voice, total.VoiceSeconds, total.Messages))
            // A message counts as a minute here, so that chats aren't always last.
            .OrderByDescending(channel => channel.VoiceSeconds + channel.Messages * 60L).Take(ChannelsShown).ToArray();
        return new MyActivity(await activity.TrackingSinceAsync(guildId, cancellationToken), mine.VoiceSeconds, mine.MutedSeconds, mine.Messages, mine.LastSeen,
            Place(total => total.VoiceSeconds), Place(total => total.Messages),
            await activity.MemberDaysAsync(guildId, UserId, since ?? today.AddDays(-89), cancellationToken), channels);
    }

    [HttpPut("me/birthday", Name = "saveMyBirthday")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> SaveBirthday(ulong guildId, BirthdayInput input, CancellationToken cancellationToken)
    {
        if (Birthday.Create(UserId, input.Month, input.Day, input.Year, clock.GetUtcNow().Year) is not { } birthday)
            return Refused(new ErrorDescriptor("Profile.Birthday", "Profile_BirthdayInvalid"));
        await birthdays.SaveAsync(birthday, cancellationToken);
        return NoContent();
    }

    [HttpDelete("me/birthday", Name = "removeMyBirthday")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RemoveBirthday(ulong guildId, CancellationToken cancellationToken)
    {
        await birthdays.RemoveAsync(UserId, cancellationToken);
        return NoContent();
    }

    /// <summary>When to get a message about other members' birthdays in this server; none turns them off.</summary>
    [HttpPut("me/birthday-alerts", Name = "saveMyBirthdayAlerts")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> SaveAlerts(ulong guildId, BirthdayAlertsInput input, CancellationToken cancellationToken)
    {
        if (input.Days.Any(days => days is < 0 or > BirthdayAlert.MaxDays))
            return Refused(new ErrorDescriptor("Profile.Alerts", "Bday_AlertsInvalid"));
        await birthdays.SetAlertsAsync(guildId, UserId, input.Days.Distinct().Order().ToArray(), cancellationToken);
        return NoContent();
    }

    /// <summary>How new episodes of one's own watch list are told, in this server's bell.</summary>
    [HttpPut("me/episode-notices", Name = "saveMyEpisodeNotices")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SaveEpisodeNotices(ulong guildId, EpisodeNoticesInput input, CancellationToken cancellationToken)
    {
        await watch.SaveDeliveryAsync(await DeliveryAsync(cancellationToken) with { Personal = input.Mode, GuildId = guildId }, cancellationToken);
        return NoContent();
    }

    /// <summary>Whether one's groups see one's game stats. Turning it off also deletes the saved stats.</summary>
    [HttpPut("me/stats", Name = "saveMyStatsSharing")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SaveStats(ulong guildId, StatsChoice input, CancellationToken cancellationToken)
    {
        var saved = await sender.Send(new SetStatsSharingCommand(UserId, input.Shares, guildId), cancellationToken);
        return saved.IsSuccess ? NoContent() : Refused(saved.Error);
    }

    private async Task<ProfileRanking[]> RankingsAsync(ulong guildId, ulong memberId, CancellationToken cancellationToken)
    {
        var people = await discord.RankedPeopleAsync(guildId, cancellationToken);
        var board = (await sender.Send(new GetLeaderboardQuery(guildId, people, Host.DefaultTimeZone), cancellationToken)).Value;
        ProfilePlace? Place(IReadOnlyList<LeaderboardEntry> ranking) => ranking.Index().Where(entry => entry.Item.UserId == memberId)
            .Select(entry => new ProfilePlace(entry.Index + 1, entry.Item.Score, entry.Item.Matches)).FirstOrDefault();
        return board.Boards.Select(kind => new ProfileRanking(kind.Kind, Place(kind.Week), Place(kind.AllTime)))
            .Where(ranking => ranking is not { Week: null, AllTime: null }).ToArray();
    }

    private async Task<MyProfile> MineAsync(ulong guildId, CancellationToken cancellationToken)
    {
        var accounts = await games.ListSteamAsync(UserId);
        var personas = accounts.Count == 0 ? new Dictionary<string, SteamPersona>() : await steam.GetPersonasAsync(accounts.Select(account => account.SteamId).ToArray(), cancellationToken);
        var list = await games.ListAsync(UserId);
        return new MyProfile(await birthdays.GetAlertsAsync(guildId, UserId, cancellationToken), PersonalWatchlist.IdFor(UserId), (await DeliveryAsync(cancellationToken)).Personal,
            accounts.Select(account => personas.GetValueOrDefault(account.SteamId) is { } persona
                ? new ProfileSteam(persona.Name, account.Label == persona.Name ? null : account.Label, account.ProfileUrl, persona.AvatarUrl, account.IsMain, account.Verified)
                : new ProfileSteam(account.Label ?? account.SteamId, null, account.ProfileUrl, null, account.IsMain, account.Verified)).ToArray(),
            (await sender.Send(new GetMyStatsQuery(UserId), cancellationToken)).Value.Shares, list.Count(game => game.Preference == GamePreference.Want), list.Count);
    }

    private async Task<EpisodeDelivery> DeliveryAsync(CancellationToken cancellationToken) =>
        (await watch.DeliveriesAsync([UserId], cancellationToken)).GetValueOrDefault(UserId) ?? new EpisodeDelivery(UserId);
}
