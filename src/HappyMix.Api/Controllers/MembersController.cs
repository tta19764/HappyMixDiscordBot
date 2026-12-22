using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Application.Activity;
using HappyMix.Application.Guilds;
using HappyMix.Application.Home;
using HappyMix.Application.Live;
using HappyMix.Application.Players;
using MediatR;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

public sealed record MembersGame(string Name, string? Url, string? ImageUrl, IReadOnlyList<ulong> Want, IReadOnlyList<ulong> Can, IReadOnlyList<ulong> Wont);

/// <param name="Total">How many games match; only the most wanted of them are listed.</param>
public sealed record MembersGames(IReadOnlyList<MembersGame> Games, int Total);

public sealed record MemberBirthday(ulong UserId, ProfileBirthday Birthday);

public sealed record LeaderboardGame(string Name, string? ImageUrl, long Seconds, int Players);

public sealed record LeaderboardRank(int Place, ulong UserId, double Score, int Matches, string? Game);

/// <param name="Top">The first places.</param>
/// <param name="Mine">The reader's own place, also below those.</param>
public sealed record LeaderboardRanking(IReadOnlyList<LeaderboardRank> Top, LeaderboardRank? Mine, int People);

public sealed record LeaderboardCategory(LeaderboardKind Kind, LeaderboardRanking Week, LeaderboardRanking AllTime);

/// <param name="Value">Seconds, messages, or a winrate in percent.</param>
public sealed record LeaderboardTitle(LeaderboardKind Kind, ulong UserId, double Value);

public sealed record LeaderboardWeek(DateOnly Start, IReadOnlyList<LeaderboardTitle> Titles);

/// <param name="TitleHour">On Sunday from this hour the week's leaders get their titles.</param>
/// <param name="WeekMatches">Fewest Dota 2 matches in a week for a winrate to count.</param>
/// <param name="Winners">Who got the titles in the last weeks, the latest first.</param>
public sealed record LeaderboardView(DateOnly WeekStart, int TitleHour, int WeekMatches, int AllTimeMatches, bool RegularsOnly, IReadOnlyList<LeaderboardCategory> Boards,
    IReadOnlyList<LeaderboardGame> GamesWeek, IReadOnlyList<LeaderboardGame> GamesAllTime, IReadOnlyList<LeaderboardWeek> Winners);

/// <summary>Everyone on the server together: who does what now, what they want to play, birthdays and the leaderboard.</summary>
[Route("api/v1/servers/{guildId}")]
[ServerMember]
public sealed class MembersController(ISender sender, IDashboardDiscord discord, IPlayerGameStore games, IBirthdayStore birthdays, GameArtwork artwork, TimeProvider clock)
    : ApiController
{
    private const int GamesShown = 60, PlacesShown = 50, WeeksShown = 6;

    [HttpGet("members", Name = "getMembers")]
    public async Task<ActionResult<ServerMembers>> Get(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetServerMembersQuery(guildId, UserId, Host.DefaultTimeZone), cancellationToken));

    /// <summary>Games from members' lists, the most wanted first.</summary>
    /// <param name="guildId">The server.</param>
    /// <param name="all">Also games nobody wants to play now.</param>
    /// <param name="search">A part of the name.</param>
    /// <param name="cancellationToken">Stops the read.</param>
    [HttpGet("members/games", Name = "getMembersGames")]
    public async Task<ActionResult<MembersGames>> Games(ulong guildId, bool all, [MaxLength(100)] string? search, CancellationToken cancellationToken)
    {
        var membership = (await sender.Send(new GetMembershipQuery(guildId), cancellationToken)).Value;
        var people = await PeopleAsync(guildId, cancellationToken);
        var found = (await games.ListForAsync(people.Keys.ToArray())).GroupBy(game => GameKeys.Normalize(game.Name)).Select(group =>
        {
            // Someone may have the same game from Steam and typed by hand.
            var answers = group.OrderBy(game => game.Preference).DistinctBy(game => game.UserId).ToArray();
            ulong[] Who(GamePreference preference) => answers.Where(game => game.Preference == preference).Select(game => game.UserId)
                .OrderBy(membership.Rank).ThenBy(id => people[id].Name, StringComparer.CurrentCultureIgnoreCase).ToArray();
            // A game picked from a catalog knows more than one typed by hand.
            return (Game: group.OrderByDescending(game => game.Provider is not null).First(), Want: Who(GamePreference.Want), Can: Who(GamePreference.Can), Wont: Who(GamePreference.Wont));
        }).Where(row => (all || row.Want.Length > 0) && (string.IsNullOrWhiteSpace(search) || row.Game.Name.Contains(search.Trim(), StringComparison.CurrentCultureIgnoreCase)))
            .OrderByDescending(row => row.Want.Length).ThenByDescending(row => row.Can.Length).ThenBy(row => row.Game.Name, StringComparer.CurrentCultureIgnoreCase).ToArray();
        var shown = found.Take(GamesShown).ToArray();
        var pictures = await artwork.PicturesAsync(shown.Where(row => Steam(row.Game) is null).Select(row => row.Game.Name), cancellationToken);
        return new MembersGames(shown.Select(row => new MembersGame(row.Game.Name, Steam(row.Game) is { } app ? SteamApps.StoreUrl(app) : null,
            Steam(row.Game) is { } id ? $"https://cdn.akamai.steamstatic.com/steam/apps/{id}/header.jpg" : pictures.GetValueOrDefault(GameArtwork.Key(row.Game.Name)),
            row.Want, row.Can, row.Wont)).ToArray(), found.Length);
    }

    /// <summary>Birthdays by day and month, the nearest first.</summary>
    [HttpGet("members/birthdays", Name = "getBirthdays")]
    public async Task<ActionResult<IReadOnlyList<MemberBirthday>>> Birthdays(ulong guildId, CancellationToken cancellationToken)
    {
        string zone = (await sender.Send(new GetGuildSettingsQuery(guildId), cancellationToken)).Value?.TimeZoneId ?? Host.DefaultTimeZone;
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), LocalTimes.FindZone(zone) ?? TimeZoneInfo.Utc).DateTime);
        var people = await PeopleAsync(guildId, cancellationToken);
        return Ok((await birthdays.ListForAsync(people.Keys.ToArray(), cancellationToken))
            .Select(birthday => new MemberBirthday(birthday.UserId, ProfileBirthday.Of(birthday, today, birthday.UserId == UserId)))
            .OrderBy(row => row.Birthday.InDays).ThenBy(row => people[row.UserId].Name, StringComparer.CurrentCultureIgnoreCase).ToArray());
    }

    [HttpGet("leaderboard", Name = "getLeaderboard")]
    public async Task<ActionResult<LeaderboardView>> Leaderboard(ulong guildId, CancellationToken cancellationToken)
    {
        var people = await discord.RankedPeopleAsync(guildId, cancellationToken);
        var board = (await sender.Send(new GetLeaderboardQuery(guildId, people, Host.DefaultTimeZone), cancellationToken)).Value;
        var titles = (await sender.Send(new GetMemberTitlesQuery(guildId, null), cancellationToken)).Value;
        LeaderboardGame[] Games(IReadOnlyList<Application.Abstractions.Activity.ServerGame> list) =>
            list.Select(game => new LeaderboardGame(game.Game, board.Picture(game.Game), game.Seconds, game.Players)).ToArray();
        return new LeaderboardView(board.WeekStart, board.Rules.TitleHour, board.Rules.WeekMatches, board.Rules.AllTimeMatches, board.RegularsOnly,
            board.Boards.Select(kind => new LeaderboardCategory(kind.Kind, Ranking(kind.Week), Ranking(kind.AllTime))).ToArray(),
            Games(board.TopGamesWeek), Games(board.TopGamesAllTime),
            titles.GroupBy(title => title.WeekStart).OrderByDescending(week => week.Key).Take(WeeksShown).Select(week => new LeaderboardWeek(week.Key,
                week.Select(title => Enum.TryParse<LeaderboardKind>(title.Kind, out var kind) ? new LeaderboardTitle(kind, title.UserId, LeaderboardTitles.Score(title.Value)) : null)
                    .OfType<LeaderboardTitle>().OrderBy(title => title.Kind).ToArray())).ToArray());
    }

    private LeaderboardRanking Ranking(IReadOnlyList<LeaderboardEntry> list)
    {
        var ranks = list.Select((entry, index) => new LeaderboardRank(index + 1, entry.UserId, entry.Score, entry.Matches, entry.Detail)).ToArray();
        return new LeaderboardRanking(ranks.Take(PlacesShown).ToArray(), ranks.FirstOrDefault(rank => rank.UserId == UserId), ranks.Length);
    }

    private async Task<Dictionary<ulong, DashboardPerson>> PeopleAsync(ulong guildId, CancellationToken cancellationToken) =>
        (await discord.PeopleAsync(guildId, cancellationToken)).Where(entry => entry.Value is { InServer: true, IsBot: false }).ToDictionary();

    private static string? Steam(PlayerGame game) => game.Provider == GroupGame.SteamProvider ? game.ExternalId : null;
}
