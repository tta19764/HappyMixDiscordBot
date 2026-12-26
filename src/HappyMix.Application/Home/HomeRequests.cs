using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Groups;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Activity;
using HappyMix.Application.Esports;
using HappyMix.Application.Events;
using HappyMix.Application.Guilds;
using HappyMix.Application.Inventory;
using HappyMix.Application.Live;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using HappyMix.Domain.Esports;
using MediatR;

namespace HappyMix.Application.Home;

public sealed record HomeTeam(string Name, int? Score, string? LogoUrl);

/// <summary>The member's open bet on a match.</summary>
public sealed record HomeBet(string Team, long Amount);

/// <summary>A followed esports match. <see cref="Game"/> is the page's slug: cs2 or dota-2.</summary>
public sealed record HomeMatch(long Id, string Game, string League, IReadOnlyList<HomeTeam> Teams, DateTimeOffset? Start, int? BestOf, int? MapNumber,
    string? MapName, HomeBet? Bet);

/// <summary>An episode that came out lately of something one of the member's groups watches.</summary>
public sealed record HomeEpisode(Guid GroupId, string GroupName, string Title, int Season, int Episode, DateTimeOffset AirsAt, int AtSeason, int AtEpisode,
    string? ImageUrl);

/// <summary>A weekly title given last week. <see cref="Value"/> is as stored: seconds, messages, or "winrate/matches".</summary>
public sealed record HomeTitle(LeaderboardKind Kind, ulong UserId, string Value, DateOnly WeekStart);

public sealed record HomeBirthday(ulong UserId, DateOnly Date, int InDays);

public sealed record HomeHappening(IReadOnlyList<HomeMatch> Live, IReadOnlyList<HomeEpisode> Episodes, IReadOnlyList<HomeTitle> Titles,
    IReadOnlyList<HomeBirthday> Birthdays);

/// <summary>What goes on in the server now: live matches, new episodes, last week's titles and birthdays.</summary>
public sealed record GetHomeHappeningQuery(GroupActor Actor, string DefaultTimeZone) : IQuery<HomeHappening>;

public enum HomeAnswer { Waiting, Going, Organizer }

public sealed record HomeEvent(Guid EventId, DateOnly Date, string Title, DateTimeOffset Start, DateTimeOffset End, string? GroupName, int Going, HomeAnswer Answer);

/// <summary>The member's next events and the followed matches coming up, each soonest first.</summary>
public sealed record HomeNext(IReadOnlyList<HomeEvent> Events, IReadOnlyList<HomeMatch> Matches);

public sealed record GetHomeNextQuery(GroupActor Actor, string DefaultTimeZone) : IQuery<HomeNext>;

public sealed record HomeGroupCard(Guid Id, string Name, int Members, DateTimeOffset? ImageAt, IReadOnlyList<ulong> InVoice, IReadOnlyList<string> Games,
    string? EventTitle, DateTimeOffset? EventStart, string? WatchTitle, int? WatchSeason, int? WatchEpisode);

/// <summary>The groups the member is in, by name.</summary>
public sealed record GetHomeGroupsQuery(GroupActor Actor) : IQuery<IReadOnlyList<HomeGroupCard>>;

/// <summary>A place in this week's ranking. <see cref="Score"/> is seconds, messages or a winrate in percent.</summary>
public sealed record HomeRank(int Place, ulong UserId, double Score, bool IsMe);

public sealed record HomeWeekBoard(LeaderboardKind Kind, IReadOnlyList<HomeRank> Top);

/// <summary>The top three of each leaderboard this week, with the member's own place when they are lower.</summary>
public sealed record GetHomeWeekQuery(ulong GuildId, ulong UserId, string DefaultTimeZone) : IQuery<IReadOnlyList<HomeWeekBoard>>;

public sealed record HomeVoicePerson(ulong UserId, string? Game, DateTimeOffset? GameSince, DateTimeOffset? JoinedAt, string? GameImageUrl);

public sealed record HomeVoiceRoom(ulong Id, string Name, IReadOnlyList<HomeVoicePerson> People);

public sealed record GetHomeVoiceQuery(ulong GuildId, ulong UserId) : IQuery<IReadOnlyList<HomeVoiceRoom>>;

/// <summary>Free hours between <see cref="HomeFree.From"/> and <see cref="HomeFree.To"/>, as hours of the day (20.5 is 20:30).</summary>
public sealed record HomeFreeSpan(double Start, double End);

public sealed record HomeFreePerson(ulong UserId, IReadOnlyList<HomeFreeSpan> Spans);

/// <summary>Who is free tonight, and the stretch when the most people are.</summary>
public sealed record HomeFree(int From, int To, IReadOnlyList<HomeFreePerson> People, int Total, HomeFreeSpan? Best, int BestCount);

public sealed record GetHomeFreeQuery(ulong GuildId, ulong UserId, string DefaultTimeZone) : IQuery<HomeFree>;

/// <param name="Medal">1 Herald … 8 Immortal; null while unranked.</param>
/// <param name="Place">The place on the leaderboard, for the best players.</param>
/// <param name="Wins">Wins over the last 30 days.</param>
public sealed record HomeDota(int? Medal, int Stars, int? Place, int Wins, int Losses);

/// <summary>FACEIT numbers. <see cref="Recent"/> has the last results, newest first, as W and L.</summary>
public sealed record HomeCs2(int? Level, int? Elo, double? WinRate, string? Recent);

/// <param name="Tier">IRON … CHALLENGER; null while unranked.</param>
/// <param name="Flex">Whether the rank is from Ranked Flex, because there is none in Solo/Duo.</param>
public sealed record HomeLol(string? Tier, string? Division, int Points, int Wins, int Losses, bool Flex);

/// <summary>
/// The member's own numbers. Null means there is nothing to show: coins are off in the server, no Steam account is linked, or
/// the member doesn't share stats of that game.
/// </summary>
public sealed record HomeYours(long? Coins, long CoinsToday, decimal? Items, decimal? ItemsChange, string Currency, HomeDota? Dota, HomeCs2? Cs2, HomeLol? Lol);

public sealed record GetHomeYoursQuery(ulong GuildId, ulong UserId, string DefaultTimeZone, string Language) : IQuery<HomeYours>;

public sealed record HomeClip(string Id, string Game, ulong AuthorId, DateTimeOffset PostedAt, string Url, string? ImageUrl, int? LengthSeconds, bool Favorite);

public sealed record GetHomeClipsQuery(ulong GuildId, ulong UserId) : IQuery<IReadOnlyList<HomeClip>>;

/// <summary>Each block of the Home page is its own query, so a slow source holds up only its block.</summary>
internal sealed class HomeHandlers(ISender sender, IDashboardDiscord discord, IClock clock, IEventStore events, IGuildGroupStore groupStore,
    IAccountLinkStore accountLinks, IGuildSettingsStore settings, IGroupImageStore images, IWatchStore watch, IMediaCatalog catalog,
    ILeaderboardStore titles, IBirthdayStore birthdays, ICoinStore coins, IPlayTimelineStore playing, IActivityStore activity, IClipStore clips, GameArtwork artwork) :
    IQueryHandler<GetHomeHappeningQuery, HomeHappening>, IQueryHandler<GetHomeNextQuery, HomeNext>,
    IQueryHandler<GetHomeGroupsQuery, IReadOnlyList<HomeGroupCard>>, IQueryHandler<GetHomeWeekQuery, IReadOnlyList<HomeWeekBoard>>,
    IQueryHandler<GetHomeVoiceQuery, IReadOnlyList<HomeVoiceRoom>>, IQueryHandler<GetHomeFreeQuery, HomeFree>,
    IQueryHandler<GetHomeYoursQuery, HomeYours>, IQueryHandler<GetHomeClipsQuery, IReadOnlyList<HomeClip>>
{
    private const int EveningStart = 18, EveningEnd = 24, FreePeople = 5, Clips = 12;
    private static readonly TimeSpan EpisodeAge = TimeSpan.FromDays(3), MatchLead = TimeSpan.FromDays(7), CatalogPatience = TimeSpan.FromSeconds(1.5);

    public async Task<Result<HomeHappening>> Handle(GetHomeHappeningQuery query, CancellationToken cancellationToken)
    {
        ulong guildId = query.Actor.GuildId;
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.UtcNow, await ZoneAsync(guildId, query.DefaultTimeZone, cancellationToken)).DateTime);
        var live = (await MatchesAsync(query.Actor, query.DefaultTimeZone, match => match.IsRunning, cancellationToken)).Take(4).ToArray();

        // Titles are given on Sunday evening for the week that ends: they stay on Home through the next week.
        var given = await titles.TitlesAsync(guildId, null, cancellationToken);
        var latest = given.Count == 0 ? default : given.Max(title => title.WeekStart);
        var people = await discord.PeopleAsync(guildId, cancellationToken);
        var fresh = given.Where(title => title.WeekStart == latest && latest.AddDays(14) > today && people.GetValueOrDefault(title.UserId) is { InServer: true })
            .Select(title => Enum.TryParse<LeaderboardKind>(title.Kind, out var kind) ? new HomeTitle(kind, title.UserId, title.Value, title.WeekStart) : null)
            .OfType<HomeTitle>().OrderBy(title => title.Kind).Take(3).ToArray();

        var members = people.Values.Where(person => person is { InServer: true, IsBot: false }).Select(person => person.Id).ToArray();
        var soon = (await birthdays.ListForAsync(members, cancellationToken)).Select(birthday => (birthday.UserId, Next: birthday.Next(today)))
            .Where(item => item.Next.DayNumber - today.DayNumber <= 3).OrderBy(item => item.Next)
            .Select(item => new HomeBirthday(item.UserId, item.Next, item.Next.DayNumber - today.DayNumber)).Take(3).ToArray();
        return new HomeHappening(live, await EpisodesAsync(query.Actor, cancellationToken), fresh, soon);
    }

    public async Task<Result<HomeNext>> Handle(GetHomeNextQuery query, CancellationToken cancellationToken)
    {
        var actor = query.Actor;
        var now = clock.UtcNow;
        ulong viewer = (await accountLinks.LoadAsync(actor.GuildId)).Member(actor.UserId);
        var names = (await groupStore.ListAsync(actor.GuildId)).ToDictionary(group => group.Id, group => group.Name);
        var mine = new List<HomeEvent>();
        foreach (var details in await events.ListForUserAsync(actor.GuildId, viewer, now))
        {
            // One row per event: its next date the member hasn't declined.
            foreach (var date in details.Occurrences.Where(date => date.Status != OccurrenceStatus.Canceled && date.End > now).OrderBy(date => date.Start))
            {
                var answer = details.Responses.FirstOrDefault(item => item.UserId == viewer && item.Date == date.Date);
                bool organizer = details.Event.OrganizerId == viewer;
                if (details.Event.CanceledAt is not null || (!organizer && answer is { Accepted: false }))
                    continue;
                mine.Add(new HomeEvent(details.Event.Id, date.Date, details.Event.Title, date.Start, date.End,
                    details.Event.GroupId is { } id ? names.GetValueOrDefault(id) : null, EventRules.Count(details, date.Date).Accepted + 1,
                    organizer ? HomeAnswer.Organizer : answer is null ? HomeAnswer.Waiting : HomeAnswer.Going));
                break;
            }
        }
        var matches = await MatchesAsync(actor, query.DefaultTimeZone,
            match => match.IsScheduled && match.BeginAt is { } at && at > now.AddHours(-1) && at < now + MatchLead, cancellationToken);
        return new HomeNext(mine.OrderBy(item => item.Start).Take(5).ToArray(), matches.OrderBy(match => match.Start).Take(4).ToArray());
    }

    public async Task<Result<IReadOnlyList<HomeGroupCard>>> Handle(GetHomeGroupsQuery query, CancellationToken cancellationToken)
    {
        var actor = query.Actor;
        var now = clock.UtcNow;
        var links = await accountLinks.LoadAsync(actor.GuildId);
        var stamps = await images.StampsAsync(actor.GuildId, cancellationToken: cancellationToken);
        var games = (await groupStore.ListGamesAsync(actor.GuildId)).ToLookup(game => game.GroupId, game => game.Name);
        var inVoice = (await discord.VoiceRoomsAsync(actor.GuildId, actor.UserId, cancellationToken)).SelectMany(room => room.Members).ToHashSet();
        var cards = new List<HomeGroupCard>();
        foreach (var group in (await groupStore.ListAsync(actor.GuildId)).Where(group => links.Includes(group.Members, actor.UserId))
                     .OrderBy(group => group.Name, StringComparer.CurrentCultureIgnoreCase))
        {
            var next = (await events.ListForGroupAsync(actor.GuildId, group.Id, now)).Where(details => details.Event.CanceledAt is null)
                .SelectMany(details => details.Occurrences.Where(date => date.Status != OccurrenceStatus.Canceled && date.End > now)
                    .Select(date => (details.Event.Title, date.Start))).OrderBy(item => item.Start).Cast<(string Title, DateTimeOffset Start)?>().FirstOrDefault();
            var watching = (await watch.ListAsync(actor.GuildId, group.Id)).Where(item => item.Status == WatchStatus.Watching).MaxBy(item => item.UpdatedAt);
            bool episodes = watching?.Kind is "series" or "anime";
            cards.Add(new HomeGroupCard(group.Id, group.Name, links.Representatives(group.Members).Length, stamps.TryGetValue(group.Id, out var at) ? at : null,
                group.Members.Where(inVoice.Contains).ToArray(), games[group.Id].Take(4).ToArray(), next?.Title, next?.Start,
                watching?.Title, episodes ? watching!.Season : null, episodes ? watching!.Episode : null));
        }
        return cards;
    }

    public async Task<Result<IReadOnlyList<HomeWeekBoard>>> Handle(GetHomeWeekQuery query, CancellationToken cancellationToken)
    {
        var people = await discord.RankedPeopleAsync(query.GuildId, cancellationToken);
        var board = (await sender.Send(new GetLeaderboardQuery(query.GuildId, people, query.DefaultTimeZone), cancellationToken)).Value;
        return board.Boards.Where(item => item.Week.Count > 0).Select(item =>
        {
            var ranks = item.Week.Select((entry, index) => new HomeRank(index + 1, entry.UserId, entry.Score, entry.UserId == query.UserId)).ToArray();
            var top = ranks.Take(3).ToArray();
            // A member below the podium takes the third line, with their real place.
            if (!top.Any(rank => rank.IsMe) && ranks.FirstOrDefault(rank => rank.IsMe) is { } me)
                top = [.. top.Take(2), me];
            return new HomeWeekBoard(item.Kind, top);
        }).Take(3).ToArray();
    }

    public async Task<Result<IReadOnlyList<HomeVoiceRoom>>> Handle(GetHomeVoiceQuery query, CancellationToken cancellationToken)
    {
        var rooms = await discord.VoiceRoomsAsync(query.GuildId, query.UserId, cancellationToken);
        if (rooms.Count == 0)
            return Array.Empty<HomeVoiceRoom>();
        var now = (await playing.ListNowAsync(rooms.SelectMany(room => room.Members).ToArray())).ToDictionary(item => item.UserId);
        var joined = await activity.LastVoiceAsync(query.GuildId, cancellationToken);
        var pictures = await artwork.PicturesAsync(now.Values.Select(item => item.Game), cancellationToken);
        return rooms.Select(room => new HomeVoiceRoom(room.Id, room.Name, room.Members.Select(id => new HomeVoicePerson(id, now.GetValueOrDefault(id)?.Game,
            now.GetValueOrDefault(id)?.Started, joined.GetValueOrDefault(id)?.Joined,
            now.GetValueOrDefault(id) is { } play ? pictures.GetValueOrDefault(GameArtwork.Key(play.Game)) : null)).ToArray())).ToArray();
    }

    public async Task<Result<HomeFree>> Handle(GetHomeFreeQuery query, CancellationToken cancellationToken)
    {
        var members = (await discord.PeopleAsync(query.GuildId, cancellationToken)).Values.Where(person => person is { InServer: true, IsBot: false })
            .Select(person => person.Id).ToArray();
        var board = (await sender.Send(new GetMembersAvailabilityQuery(query.GuildId, members, null, query.DefaultTimeZone), cancellationToken)).Value;
        var free = board.Rows.Select(row => new HomeFreePerson(row.UserId, row.Ranges.Where(range => !range.Tentative)
                .Select(range => new HomeFreeSpan(Math.Max(EveningStart, GroupAvailabilityBoard.StartHours(range)), Math.Min(EveningEnd, GroupAvailabilityBoard.EndHours(range))))
                .Where(span => span.End > span.Start).OrderBy(span => span.Start).ToArray()))
            .Where(person => person.Spans.Count > 0).ToArray();
        var (best, count) = Best(free);
        return new HomeFree(EveningStart, EveningEnd, free.OrderByDescending(person => person.UserId == query.UserId)
            .ThenByDescending(person => person.Spans.Sum(span => span.End - span.Start)).Take(FreePeople).ToArray(), free.Length, best, count);
    }

    /// <summary>The time of an hour or more when the most people are all free, the longest such time first; at least two people.</summary>
    internal static (HomeFreeSpan? Span, int Count) Best(IReadOnlyList<HomeFreePerson> people)
    {
        var spans = people.SelectMany(person => person.Spans).ToArray();
        var best = (from start in spans.Select(span => span.Start).Distinct()
                    from end in spans.Select(span => span.End).Distinct()
                    where end - start >= 1
                    let count = people.Count(person => person.Spans.Any(span => span.Start <= start && span.End >= end))
                    where count >= 2
                    orderby count descending, end - start descending, start
                    select (Span: new HomeFreeSpan(start, end), Count: count)).FirstOrDefault();
        return (best.Span, best.Count);
    }

    public async Task<Result<HomeYours>> Handle(GetHomeYoursQuery query, CancellationToken cancellationToken)
    {
        long? balance = null;
        long gained = 0;
        if ((await coins.GetSettingsAsync(query.GuildId, cancellationToken)).Enabled)
        {
            var zone = await ZoneAsync(query.GuildId, query.DefaultTimeZone, cancellationToken);
            var midnight = LocalTimes.StartOfDay(DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.UtcNow, zone).DateTime), zone);
            balance = await coins.BalanceAsync(query.GuildId, query.UserId, cancellationToken);
            gained = (await coins.HistoryAsync(query.GuildId, query.UserId, null, 100, cancellationToken)).Where(entry => entry.At >= midnight).Sum(entry => entry.Amount);
        }
        var (dota, cs2, lol) = Stats((await sender.Send(new GetMyStatsQuery(query.UserId), cancellationToken)).Value);
        var inventory = await sender.Send(new GetInventoryQuery(query.UserId, query.UserId, query.Language), cancellationToken);
        if (!inventory.IsSuccess || inventory.Value is not { Accounts.Count: > 0 } view)
            return new HomeYours(balance, gained, null, null, "USD", dota, cs2, lol);
        // Without exchange rates the value stays in dollars.
        var currency = InventoryValuation.Convert(1, view.Currency, view.Rates) is null ? InventoryCurrency.Usd : view.Currency;
        var days = view.History.OrderByDescending(day => day.Day).Take(2).ToArray();
        decimal? change = days.Length == 2 && days[0].Total != days[1].Total ? InventoryValuation.Convert(days[0].Total - days[1].Total, currency, view.Rates) : null;
        return new HomeYours(balance, gained, InventoryValuation.Convert(view.Value.Total, currency, view.Rates), change,
            currency switch { InventoryCurrency.Eur => "EUR", InventoryCurrency.Uah => "UAH", _ => "USD" }, dota, cs2, lol);
    }

    /// <summary>The numbers of the main shown account of each game that has any.</summary>
    internal static (HomeDota?, HomeCs2?, HomeLol?) Stats(MyStats mine)
    {
        if (!mine.Shares)
            return (null, null, null);
        var accounts = mine.Accounts.Where(account => account.Show).OrderByDescending(account => account.Account.IsMain).ToArray();
        var dota = accounts.Select(account => GameStats.Read<DotaProfile>(account.Dota)).FirstOrDefault(profile => profile is not null);
        var cs2 = accounts.Select(account => GameStats.Read<Cs2Profile>(account.Cs2)).FirstOrDefault(profile => profile is not null);
        var lol = mine.Riot.Where(account => account.Account.ShowStats).Select(account => account.Profile).FirstOrDefault(profile => profile is not null);
        var medal = GameStats.DotaMedal(dota?.RankTier);
        var rank = lol?.Ranks.OrderByDescending(item => item.Queue == "RANKED_SOLO_5x5").FirstOrDefault();
        return (dota is null ? null : new HomeDota(medal?.Medal, medal?.Stars ?? 0, dota.LeaderboardRank, dota.Wins, dota.Losses),
            cs2 is null ? null : new HomeCs2(cs2.Level, cs2.Elo, cs2.WinRate, cs2.Recent),
            lol is null ? null : new HomeLol(rank?.Tier, rank?.Division, rank?.Points ?? 0, rank?.Wins ?? 0, rank?.Losses ?? 0,
                rank is not null && rank.Queue != "RANKED_SOLO_5x5"));
    }

    public async Task<Result<IReadOnlyList<HomeClip>>> Handle(GetHomeClipsQuery query, CancellationToken cancellationToken)
    {
        var channels = await discord.ClipChannelsAsync(query.GuildId, query.UserId, cancellationToken);
        var (found, _) = await clips.ListAsync(query.GuildId, new ClipFilter(query.UserId, ClipView.All, channels), null, 0, Clips, cancellationToken);
        return found.Select(entry => new HomeClip(entry.Clip.ClipId, entry.Clip.GameName, entry.Clip.AuthorId, entry.Clip.PostedAt, entry.Clip.Url,
            entry.Clip.ImageUrl ?? entry.GameImageUrl, entry.Clip.LengthSeconds, entry.Favorite)).ToArray();
    }

    private async Task<IReadOnlyList<HomeMatch>> MatchesAsync(GroupActor actor, string defaultZone, Func<EsportsMatch, bool> wanted, CancellationToken cancellationToken)
    {
        var week = await sender.Send(new GetEsportsWeekQuery(actor.GuildId, defaultZone), cancellationToken);
        var matches = week.IsSuccess ? week.Value.Matches.Where(wanted).ToArray() : [];
        if (matches.Length == 0)
            return [];
        var bets = (await coins.BetsAsync(actor.GuildId, openOnly: true, cancellationToken)).Where(bet => bet.UserId == actor.UserId).ToArray();
        return matches.Select(match =>
        {
            var map = match.Games.Where(game => string.Equals(game.Status, "running", StringComparison.OrdinalIgnoreCase)).MinBy(game => game.Position);
            var bet = bets.FirstOrDefault(item => item.MatchId == match.Id && item.Game == (int)match.Game);
            return new HomeMatch(match.Id, match.Game == Esport.Dota2 ? "dota-2" : "cs2", match.LeagueName,
                match.Opponents.Select(team => new HomeTeam(team.Name, match.Results.FirstOrDefault(result => result.TeamId == team.Id)?.Score, team.ImageUrl)).ToArray(),
                match.BeginAt, match.BestOf, map?.Position, map?.Map, bet is null ? null : new HomeBet(bet.TeamName, bet.Amount));
        }).ToArray();
    }

    /// <summary>Episodes of the last few days that a group of the member hasn't got to yet.</summary>
    private async Task<IReadOnlyList<HomeEpisode>> EpisodesAsync(GroupActor actor, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var links = await accountLinks.LoadAsync(actor.GuildId);
        // The catalog remembers what it was told; a slow answer never holds up the block, and is there the next time.
        using var patience = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        patience.CancelAfter(CatalogPatience);
        var watching = new List<(GuildGroup Group, WatchItem Item)>();
        foreach (var group in (await groupStore.ListAsync(actor.GuildId)).Where(group => links.Includes(group.Members, actor.UserId)))
            watching.AddRange((await watch.ListAsync(actor.GuildId, group.Id)).Where(item => item.Status == WatchStatus.Watching && item.Kind is "series" or "anime")
                .Select(item => (group, item)));
        var found = (await Task.WhenAll(watching.Select(async pair =>
        {
            var (group, item) = pair;
            if (item.Source is not { } source || item.ExternalId is not { } id)
                return null;
            try
            {
                var latest = (await catalog.EpisodesAsync(new MediaRef(source, id), now - EpisodeAge, now, patience.Token))
                    .Where(episode => episode.AirsAt <= now && (item.Kind == "anime" || episode.Season > item.Season
                        || (episode.Season == item.Season && episode.Number >= item.Episode))).MaxBy(episode => episode.AirsAt);
                return latest is null ? null : new HomeEpisode(group.Id, group.Name, item.Title, latest.Season, latest.Number, latest.AirsAt, item.Season, item.Episode, item.ImageUrl);
            }
            catch (Exception error) when (error is HttpRequestException || (error is OperationCanceledException && !cancellationToken.IsCancellationRequested))
            {
                return null;
            }
        }))).OfType<HomeEpisode>();
        return found.OrderByDescending(episode => episode.AirsAt).Take(4).ToArray();
    }

    private async Task<TimeZoneInfo> ZoneAsync(ulong guildId, string defaultZone, CancellationToken cancellationToken) =>
        ((await settings.GetAsync(guildId, cancellationToken))?.TimeZoneId is { } id ? LocalTimes.FindZone(id) : null) ?? LocalTimes.FindZone(defaultZone) ?? TimeZoneInfo.Utc;
}
