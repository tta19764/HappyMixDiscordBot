using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Groups;

/// <summary>A champion a member plays the most, by League of Legends' own count.</summary>
/// <param name="Account">The Riot ID.</param>
public sealed record MemberMastery(ulong UserId, string Account, string Champion, string? ImageUrl, int Level, long Points, DateTimeOffset? LastPlayed);

/// <param name="Page">The cards of everyone who shares and their latest matches, not only those played together.</param>
/// <param name="Sharing">Members who share their stats, with a card in this game or not.</param>
/// <param name="Enabled">The bot can read this game's stats: it has the key they need.</param>
/// <param name="Linked">The reader has linked an account of this game.</param>
public sealed record ServerStatsPage(GroupStatsPage Page, IReadOnlyList<MemberMastery> Mastery, int Sharing, bool Enabled, bool YouShare, bool Linked);

/// <summary>One game's stats of the whole server, drawn like those on a group's Stats tab.</summary>
/// <param name="MemberIds">The server's members, without bots.</param>
/// <param name="Season">For CS2: a FACEIT season's number or <see cref="SeasonStats.AllTime"/>; null for the usual one.</param>
public sealed record GetServerStatsPageQuery(ulong GuildId, ulong UserId, IReadOnlyCollection<ulong> MemberIds, StatsGame Game, string? Season = null) : IQuery<ServerStatsPage>;

internal sealed partial class GroupStatsPageHandler : IQueryHandler<GetServerStatsPageQuery, ServerStatsPage>
{
    private const int ServerMatches = 60;

    public async Task<Result<ServerStatsPage>> Handle(GetServerStatsPageQuery query, CancellationToken cancellationToken)
    {
        var found = await sender.Send(new GetServerStatsQuery(query.GuildId, query.MemberIds, query.Game), cancellationToken);
        if (found.IsFailure)
            return Result.Failure<ServerStatsPage>(found.Error);
        var server = found.Value;
        var mine = (await sender.Send(new GetMyStatsQuery(query.UserId), cancellationToken)).Value;
        bool lol = query.Game == StatsGame.Lol;
        ulong[] people = [.. server.Cards.Select(card => card.UserId).Concat(server.LolCards.Select(card => card.UserId)).Distinct()];
        var season = query.Game == StatsGame.Cs2 ? await SeasonStats.ViewAsync(store, server.Cards, query.Season, server.Now) : null;
        var saved = season?.Season is not null ? season.Matches : lol || people.Length == 0 ? [] : await store.ListMatchesAsync(people, clock.UtcNow.AddDays(-30));
        var matches = saved.Where(match => match.Game == query.Game).GroupBy(match => match.MatchId)
            .Select(match => new GroupRecap(Guid.Empty, query.Game, match.Key, match.First().StartedAt, match.First().DurationSeconds, [.. match.DistinctBy(player => player.UserId)]))
            .OrderByDescending(match => match.StartedAt).Take(season?.Season is null ? ServerMatches : SeasonMatches).ToArray();
        var stats = new GroupStats([query.Game], season?.Cards ?? server.Cards, mine.Shares, true, mine.Accounts.Count > 0, server.Cs2Enabled, server.Now)
        {
            LolCards = server.LolCards,
            LolAram = server.LolAram,
            RiotEnabled = mine.RiotEnabled,
            Recaps = await DetailedAsync(matches),
            LolGames = server.LolCards.SelectMany(card => (card.Profile?.Matches ?? []).Select(match => (card.UserId, Match: match)))
                .GroupBy(item => item.Match.MatchId, StringComparer.Ordinal)
                .Select(match => new LolTogether(match.Key, match.First().Match.StartedAt, match.First().Match.DurationSeconds, match.First().Match.QueueId, [.. match]))
                .OrderByDescending(match => match.StartedAt).Take(ServerMatches).ToArray()
        };
        var mastery = server.LolCards.Where(card => card is { Account: not null, Profile: not null }).SelectMany(card => card.Profile!.Mastery.Select(item => new MemberMastery(card.UserId, card.Account!.RiotId,
                item.Champion, item.ChampionKey.Length > 0 ? LolStats.ChampionImage(card.Profile.DataVersion, item.ChampionKey) : null, item.Level, item.Points, item.LastPlayed)))
            .OrderByDescending(item => item.Points).ToArray();
        return new ServerStatsPage(Page(stats, query.Game) with { Season = season?.Choice }, mastery, server.Sharing,
            query.Game switch { StatsGame.Lol => mine.RiotEnabled, StatsGame.Cs2 => server.Cs2Enabled, _ => true }, mine.Shares, lol ? mine.Riot.Count > 0 : mine.Accounts.Count > 0);
    }
}
