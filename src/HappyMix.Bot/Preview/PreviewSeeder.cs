using HappyMix.Application.Abstractions.Barotrauma;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Looks;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Places;
using HappyMix.Application.Abstractions.Streaks;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Events;
using HappyMix.Application.Guilds;
using HappyMix.Application.Settings;
using MediatR;

namespace HappyMix.Bot.Preview;

/// <summary>
/// Fills the preview database with sample data: groups, events, watchlists, a month of voice and messages, coins
/// and a shop. Each part is added when missing; delete the preview database (data/preview.db) to start over.
/// </summary>
internal sealed partial class PreviewSeeder(IServiceProvider services, ILogger<PreviewSeeder> logger) : BackgroundService
{
    private const ulong Guild = PreviewWorld.GuildId;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // After the database migrations ran at startup.
        await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
        var sender = services.GetRequiredService<ISender>();
        var owner = new GroupActor(Guild, PreviewWorld.DefaultUser, true);
        var people = PreviewWorld.People.Select(person => person.Id).ToArray();
        ulong P(int index) => people[index];
        var now = services.GetRequiredService<IClock>().UtcNow;
        await services.GetRequiredService<HappyMix.Application.Hearthstone.BattlegroundsBook>().RefreshAsync(stoppingToken);
        // Today is always in the middle of the esports week, so the sample matches around it never fall into another one.
        var weekStart = TimeZoneInfo.ConvertTime(now, TimeZoneInfo.FindSystemTimeZoneById(Kyiv)).AddDays(-3).DayOfWeek;
        await sender.Send(new SaveServerSettingsCommand(Guild, PreviewWorld.DefaultUser, Kyiv,
            new Dictionary<string, string> { ["esports.weekStart"] = weekStart.ToString() }, [], []), stoppingToken);
        var random = new Random(7);
        // Each part fills in only when it's missing, so a preview stopped halfway through finishes on the next start.
        bool seeded = false;
        void Seeding()
        {
            if (!seeded)
                LogSeeding(logger);
            seeded = true;
        }

        if ((await sender.Send(new GetVisibleGroupsQuery(owner, false), stoppingToken)).Value is not { Length: > 0 })
        {
            Seeding();
            // Groups.
            (string Name, int Organizer, int[] Members)[] plan =
            [
                ("CS Friday stack", 0, [1, 2, 5, 7, 9]), ("Anime club", 4, [6, 8, 0, 11]), ("Dota squad", 3, [10, 0])
            ];
            // Through the same commands as the dashboard: the organizer creates the group, invites, and each member accepts.
            foreach (var (name, organizer, members) in plan)
            {
                var actor = new GroupActor(Guild, P(organizer), false);
                await sender.Send(new CreateGroupCommand(actor, name, "Sample group of the local preview.", []), stoppingToken);
                foreach (int member in members)
                {
                    var token = Guid.NewGuid();
                    await sender.Send(new InviteGroupMemberCommand(actor, name, P(member), token), stoppingToken);
                    await sender.Send(new ResolveGroupInviteCommand(new GroupActor(Guild, P(member), false), name, token, true), stoppingToken);
                }
            }
        }
        var ids = (await sender.Send(new GetVisibleGroupsQuery(owner, false), stoppingToken)).Value!.ToDictionary(group => group.Name, group => group.Id);

        if ((await services.GetRequiredService<IEventStore>().ListForUserAsync(Guild, P(0), now.AddYears(-1))).Count == 0)
        {
            Seeding();
            // Events.
            var today = DateOnly.FromDateTime(now.UtcDateTime);
            await sender.Send(new CreateEventCommand(Guild, P(0), Guid.NewGuid(), ids["CS Friday stack"], [], "Faceit 5-stack", "Bring your best aim.",
                today, "21:00", "23:30", "Europe/Kyiv", "Europe/Kyiv", EventRecurrence.Weekly, [today.DayOfWeek], today.AddDays(56)), stoppingToken);
            await sender.Send(new CreateEventCommand(Guild, P(4), Guid.NewGuid(), ids["Anime club"], [], "Frieren watch party", null,
                today.AddDays(3), "19:00", "21:00", "Europe/Kyiv", "Europe/Kyiv", EventRecurrence.Once, [], null), stoppingToken);
            await sender.Send(new CreateEventCommand(Guild, P(5), Guid.NewGuid(), null, [P(0), P(1), P(9)], "Board games night", null,
                today.AddDays(5), "18:00", "22:00", "Europe/Kyiv", "Europe/Kyiv", EventRecurrence.Once, [], null), stoppingToken);

        }

        var watch = services.GetRequiredService<IWatchStore>();
        if ((await watch.ListAsync(Guild, ids["Anime club"])).Count == 0)
        {
            Seeding();
            // Watchlists: titles that are still airing, so episode notices have something to announce.
            async Task WatchAsync(Guid list, ulong guild, string kind, string title, string source, string id, WatchStatus status, int season, int episode, ulong by) =>
                await watch.AddAsync(new WatchItem(Guid.NewGuid(), guild, list, kind, title, null, null, source, id, status, season, episode, null, by,
                    now.AddDays(-20), now.AddDays(-1), null));
            await WatchAsync(ids["Anime club"], Guild, "anime", "One Piece", "anilist", "21", WatchStatus.Watching, 1, 1150, P(4));
            await WatchAsync(ids["Anime club"], Guild, "anime", "Frieren: Beyond Journey's End", "anilist", "154587", WatchStatus.Watched, 1, 28, P(4));
            await WatchAsync(ids["CS Friday stack"], Guild, "series", "Arcane", "tvmaze", "55138", WatchStatus.Watching, 2, 4, P(0));
            await WatchAsync(ids["CS Friday stack"], Guild, "series", "The Last of Us", "tvmaze", "46562", WatchStatus.Planned, 1, 1, P(0));
            await WatchAsync(Application.Watch.PersonalWatchlist.IdFor(P(0)), 0, "series", "The Last of Us", "tvmaze", "46562", WatchStatus.Watching, 1, 1, P(0));

        }

        // Their dates for the calendar, without waiting for the job.
        await sender.Send(new HappyMix.Application.Calendar.RenewReleaseDatesCommand(), stoppingToken);

        var coins = services.GetRequiredService<ICoinStore>();
        if (!(await coins.GetSettingsAsync(Guild, stoppingToken)).Enabled)
        {
            Seeding();
            // Coins: on, a shop with two roles, some earnings and a penalty.
            await coins.SaveSettingsAsync(new CoinSettings(Guild, true, PenaltyChannelId: PreviewWorld.PenaltyChannel, Odds: OddsFrom.Bookmakers), stoppingToken);
            await coins.SetShopRoleAsync(Guild, PreviewWorld.ExtraRoles[0].Id, 20, stoppingToken);
            await coins.SetShopRoleAsync(Guild, PreviewWorld.ExtraRoles[1].Id, 60, stoppingToken);
            foreach (var person in people)
                await coins.AddAsync(Guild, person, 100 + random.Next(1500), "activity", null, null, now.AddDays(-2), false, stoppingToken);
            await coins.TakeUpToAsync(Guild, P(7), 150, "penalty", "Spamming #general", P(0), now.AddDays(-1), stoppingToken);
        }

        // A penalty of the signed-in person's own, to try an appeal.
        if ((await coins.HistoryAsync(Guild, P(0), "penalty", 1, stoppingToken)).Count == 0)
            await coins.TakeUpToAsync(Guild, P(0), 40, "penalty", "Late for the Friday stack", P(4), now.AddHours(-5), stoppingToken);

        // Game news: three games, their channels and roles. Channels made in an earlier run are gone with that run's world.
        var news = services.GetRequiredService<HappyMix.Application.Abstractions.News.IGameNewsStore>();
        if ((await news.ListAsync(stoppingToken)).Count == 0)
        {
            Seeding();
            string guild = PreviewWorld.Id(Guild), channel = PreviewWorld.Id(PreviewWorld.AnnouncementsChannel);
            long since = now.AddDays(-30).ToUnixTimeSeconds();
            foreach (var (app, name, by, role, kinds) in new[]
                     {
                         (570u, "Dota 2", 3, 0, HappyMix.Application.Abstractions.News.GameNewsSources.Official),
                         (730u, "Counter-Strike 2", 0, 1, HappyMix.Application.Abstractions.News.GameNewsSources.All),
                         (739630u, "Phasmophobia", 1, 2, HappyMix.Application.Abstractions.News.GameNewsSources.PatchNotes)
                     })
                await news.AddAsync(new(guild, app, name, PreviewWorld.Id(P(by)), channel, PreviewWorld.Id(PreviewWorld.NewsRoles[role].Id), since, false, kinds), stoppingToken);
        }

        // Looks that some of them wear, as presents.
        var looks = services.GetRequiredService<ILookStore>();
        if ((await looks.ListAsync(Guild, stoppingToken)).Count == 0)
            foreach (var (person, look) in new[]
                     {
                         (1, "frame-fire"), (1, "name-orchid"), (1, "badge-flame"), (1, "effect-embers"), (2, "frame-laurel"), (2, "badge-crown"), (3, "frame-pixel"),
                         (3, "badge-skull"), (4, "frame-glow"), (4, "name-sunset"), (4, "effect-stars"), (5, "frame-orbit"), (5, "name-ocean"), (6, "frame-gold"),
                         (6, "badge-clover"), (8, "frame-spectrum"), (8, "badge-moon"), (9, "name-shine"), (9, "badge-bolt"), (9, "effect-grid")
                     })
                await looks.AddAsync(new LookRental(0, Guild, P(person), look, 0, now, now.AddDays(30), false, true, P(0)), [], stoppingToken);

        // Fonts and nameplates came later than the looks above.
        if ((await looks.ListAsync(Guild, stoppingToken)).All(look => !look.LookId.StartsWith("plate-", StringComparison.Ordinal)))
            foreach (var (person, look) in new[]
                     {
                         (1, "plate-ember"), (2, "font-hand"), (2, "plate-gold"), (3, "font-mono"), (4, "font-serif"), (5, "plate-tide"), (6, "font-caps"), (8, "plate-aurora"),
                         (9, "plate-neon"), (9, "font-wide")
                     })
                await looks.AddAsync(new LookRental(0, Guild, P(person), look, 0, now, now.AddDays(30), false, true, P(0)), [], stoppingToken);

        // And these still later.
        if ((await looks.ListAsync(Guild, stoppingToken)).All(look => look.LookId != "frame-cat"))
            foreach (var (person, look) in new[]
                     {
                         (7, "frame-cat"), (7, "effect-butterflies"), (7, "name-aurora"), (10, "frame-electric"), (10, "effect-thunder"), (10, "plate-galaxy"),
                         (11, "frame-sakura"), (11, "effect-petals"), (11, "badge-cat")
                     })
                await looks.AddAsync(new LookRental(0, Guild, P(person), look, 0, now, now.AddDays(30), false, true, P(0)), [], stoppingToken);

        // League of Legends: Riot accounts (answered by PreviewRiot), a LoL group, and Dota 2 with LoL on the Dota squad, so a
        // group with both games shows the game switch. Sharing is turned on first, so linking fetches each card.
        var riotAccounts = services.GetRequiredService<HappyMix.Application.Abstractions.Players.IRiotAccountStore>();
        if ((await riotAccounts.ListAsync(P(0))).Count == 0)
        {
            Seeding();
            if (!ids.ContainsKey("League five"))
            {
                var organizer = new GroupActor(Guild, P(2), false);
                await sender.Send(new CreateGroupCommand(organizer, "League five", "Sample League of Legends group of the local preview.", []), stoppingToken);
                foreach (int member in new[] { 0, 5, 6, 9 })
                {
                    var token = Guid.NewGuid();
                    await sender.Send(new InviteGroupMemberCommand(organizer, "League five", P(member), token), stoppingToken);
                    await sender.Send(new ResolveGroupInviteCommand(new GroupActor(Guild, P(member), false), "League five", token, true), stoppingToken);
                }
                ids = (await sender.Send(new GetVisibleGroupsQuery(owner, false), stoppingToken)).Value!.ToDictionary(group => group.Name, group => group.Id);
            }
            // Added by the organizers, like on the dashboard.
            await sender.Send(new AddGroupGameCommand(new GroupActor(Guild, P(2), false), ids["League five"], "League of Legends", null,
                GroupGame.IgdbProvider, "115"), stoppingToken);
            var dotaOrganizer = new GroupActor(Guild, P(3), false);
            await sender.Send(new AddGroupGameCommand(dotaOrganizer, ids["Dota squad"], "Dota 2", "570"), stoppingToken);
            await sender.Send(new AddGroupGameCommand(new GroupActor(Guild, P(0), false), ids["CS Friday stack"], "Counter-Strike 2", "730"), stoppingToken);
            await sender.Send(new AddGroupGameCommand(dotaOrganizer, ids["Dota squad"], "League of Legends", null, GroupGame.IgdbProvider, "115"), stoppingToken);
            foreach (int person in PreviewRiot.Linked.Select(item => item.Person).Distinct())
                await sender.Send(new Application.Stats.SetStatsSharingCommand(P(person), true, Guild), stoppingToken);
            foreach (var (person, riotId) in PreviewRiot.Linked)
                await sender.Send(new Application.Players.LinkRiotCommand(P(person), riotId, "euw1", Guild), stoppingToken);
        }

        // Dota 2: Steam accounts with cards from PreviewOpenDota, read again on every start so that they are never old.
        var steamPlayers = services.GetRequiredService<HappyMix.Application.Abstractions.Players.IPlayerGameStore>();
        var statsStore = services.GetRequiredService<HappyMix.Application.Abstractions.Stats.IGameStatsStore>();
        var statsDirectory = services.GetRequiredService<HappyMix.Application.Abstractions.Stats.IGameStatsDirectory>();
        bool firstDota = (await steamPlayers.ListSteamAsync(P(1))).Count == 0;
        if (firstDota)
            Seeding();
        foreach (var (person, _, _) in PreviewOpenDota.Players)
        {
            string steamId = PreviewFaceit.SteamId(person);
            var seededAt = DateTimeOffset.UtcNow;
            if (firstDota)
            {
                await sender.Send(new Application.Stats.SetStatsSharingCommand(P(person), true, Guild), stoppingToken);
                await steamPlayers.SaveSteamAsync(new HappyMix.Application.Abstractions.Players.SteamAccount(P(person), steamId, true, seededAt, null));
                if (person == 1)
                    await steamPlayers.SetTradeTokenAsync(P(person), steamId, "Preview1");
            }
            if ((await statsDirectory.GetDotaAsync(steamId, stoppingToken)).Profile is { } profile)
                await statsStore.SaveCachedAsync(new HappyMix.Application.Abstractions.Stats.CachedStats(P(person), HappyMix.Application.Abstractions.Stats.StatsGame.Dota2,
                    HappyMix.Application.Abstractions.Stats.StatsStatus.Ok,
                    System.Text.Json.JsonSerializer.Serialize(profile, HappyMix.Application.Stats.GameStats.Json), seededAt)
                {
                    SteamId = steamId,
                    SucceededAt = seededAt
                });
            await sender.Send(new Application.Stats.RefreshPlayerMatchesCommand(P(person)), stoppingToken);
        }
        // Whole matches, so that games together have both teams at once and not after a few scheduled runs.
        var played = await statsStore.ListMatchesAsync([.. PreviewOpenDota.Players.Select(player => P(player.Person))], DateTimeOffset.UtcNow.AddDays(-31));
        foreach (var match in played.Where(item => item.Game == HappyMix.Application.Abstractions.Stats.StatsGame.Dota2).DistinctBy(item => item.MatchId))
            if ((await statsDirectory.GetMatchDetailAsync(HappyMix.Application.Abstractions.Stats.StatsGame.Dota2, match.MatchId, stoppingToken)).Profile is { } whole)
                await statsStore.SaveMatchDetailAsync(whole, match.StartedAt, DateTimeOffset.UtcNow);

        // League cards are read again too: matches saved by an older preview list only one linked player.
        var riot = services.GetRequiredService<HappyMix.Application.Abstractions.Stats.IRiotDirectory>();
        foreach (int person in PreviewRiot.Linked.Select(item => item.Person).Distinct())
            foreach (var account in await riotAccounts.ListAsync(P(person)))
                if ((await riot.GetLolAsync(account.Puuid, account.Region, null, stoppingToken)).Profile is { } lol)
                    await statsStore.SaveCachedAsync(new HappyMix.Application.Abstractions.Stats.CachedStats(P(person), HappyMix.Application.Abstractions.Stats.StatsGame.Lol,
                        HappyMix.Application.Abstractions.Stats.StatsStatus.Ok,
                        System.Text.Json.JsonSerializer.Serialize(lol, HappyMix.Application.Stats.GameStats.Json), DateTimeOffset.UtcNow)
                    {
                        SteamId = account.Puuid,
                        SucceededAt = DateTimeOffset.UtcNow
                    });

        // A twink OpenDota has nothing public for: listed under "no Dota 2 card yet" on the Members tab.
        if ((await steamPlayers.ListSteamAsync(P(3))).Count == 1)
        {
            Seeding();
            var seededAt = DateTimeOffset.UtcNow;
            const string twink = "76561198000199003";
            await steamPlayers.SaveSteamAsync(new HappyMix.Application.Abstractions.Players.SteamAccount(P(3), twink, true, seededAt, null) { IsMain = false, Label = "smurf" });
            await statsStore.SaveCachedAsync(new HappyMix.Application.Abstractions.Stats.CachedStats(P(3), HappyMix.Application.Abstractions.Stats.StatsGame.Dota2,
                HappyMix.Application.Abstractions.Stats.StatsStatus.NoPublicData, null, seededAt, "No ranked matches.") { SteamId = twink });
        }

        // CS2: FACEIT cards for the seeded Steam accounts that PreviewFaceit knows, for the CS2 Members tab.
        // (Seeded again when an older preview database has cards from before the Elo of every day.)
        if ((await statsStore.ListCachedAsync([P(1)])).FirstOrDefault(item => item.Game == HappyMix.Application.Abstractions.Stats.StatsGame.Cs2) is not { Payload: { } cs2Payload }
            || !cs2Payload.Contains("\"eloHistory\":[{", StringComparison.Ordinal))
        {
            Seeding();
            var seededAt = DateTimeOffset.UtcNow;
            foreach (var (person, profile) in PreviewFaceit.Players)
                await statsStore.SaveCachedAsync(new HappyMix.Application.Abstractions.Stats.CachedStats(P(person), HappyMix.Application.Abstractions.Stats.StatsGame.Cs2,
                    HappyMix.Application.Abstractions.Stats.StatsStatus.Ok,
                    System.Text.Json.JsonSerializer.Serialize(PreviewFaceit.WithHistory(profile, person, DateOnly.FromDateTime(seededAt.UtcDateTime)),
                        HappyMix.Application.Stats.GameStats.Json), seededAt)
                {
                    SteamId = PreviewFaceit.SteamId(person),
                    SucceededAt = seededAt
                });
            // A few FACEIT matches of the last days for each of them.
            await statsStore.SaveMatchesAsync([.. PreviewFaceit.Players.SelectMany(player => PreviewFaceit.Matches(player.Key, P(player.Key), seededAt).Take(8)).Select(match =>
                new HappyMix.Application.Abstractions.Stats.PlayerMatch(match.UserId, HappyMix.Application.Abstractions.Stats.StatsGame.Cs2, match.MatchId,
                    match.FinishedAt.AddSeconds(-match.Rounds!.Value * 105), match.Rounds!.Value * 105, match.Won, match.Map, null, match.Kills, match.Deaths, match.Assists,
                    match.Headshots, $"{match.OurScore} / {match.TheirScore}"))]);
        }
        // Their matches of every season, like the job reads them.
        await sender.Send(new Application.Stats.ReadFaceitMatchesCommand(200), stoppingToken);

        // Steam inventories: items and prices from the fake Steam Community's catalog, 45 days of values, a twink that isn't
        // proven yet, members who share their value, and two price alerts of yours (one already under its target, so the
        // first refresh sends a DM to the preview outbox).
        var inventory = services.GetRequiredService<HappyMix.Application.Abstractions.Inventory.IInventoryStore>();
        if ((await inventory.PricesAsync(stoppingToken)).Count == 0)
        {
            Seeding();
            var today = DateOnly.FromDateTime(now.UtcDateTime);
            await steamPlayers.SaveSteamAsync(new HappyMix.Application.Abstractions.Players.SteamAccount(P(0), "76561198000100099", false, now, null)
            {
                IsMain = false, Label = "Smurf"
            });
            foreach (int person in new[] { 0, 1, 3, 4, 7 })
            {
                string steamId = (76561198000100000L + person).ToString(System.Globalization.CultureInfo.InvariantCulture);
                foreach (var game in HappyMix.Application.Inventory.InventoryValuation.Games)
                {
                    if (PreviewSteamMarket.IsPrivate(steamId))
                    {
                        await inventory.SaveScanAsync(new HappyMix.Application.Abstractions.Inventory.InventoryScan(steamId, game,
                            HappyMix.Application.Abstractions.Inventory.InventoryStatus.Private, now.AddHours(-3), 0), [], stoppingToken);
                        continue;
                    }
                    var items = PreviewSteamMarket.Holdings(steamId, game).Select(holding => PreviewSteamMarket.Item(steamId, holding)).ToArray();
                    await inventory.SaveScanAsync(new HappyMix.Application.Abstractions.Inventory.InventoryScan(steamId, game,
                        HappyMix.Application.Abstractions.Inventory.InventoryStatus.Ok, now.AddHours(-2 - person), items.Sum(item => item.Count)), items, stoppingToken);
                }
                if (PreviewSteamMarket.IsPrivate(steamId))
                    continue;
                for (int day = 45; day >= 1; day--)
                {
                    var date = today.AddDays(-day);
                    decimal Value(HappyMix.Application.Abstractions.Inventory.InventoryGame game) => PreviewSteamMarket.Holdings(steamId, game)
                        .Select(holding => (Item: PreviewSteamMarket.Catalog[holding.Index], holding.Count))
                        .Where(pair => pair.Item.Marketable && (day < 20 || pair.Item.Price < 500)) // the knife came 20 days ago
                        .Sum(pair => PreviewSteamMarket.PriceOn(pair.Item.Name, pair.Item.Price, date) * pair.Count);
                    await inventory.SaveSnapshotAsync(new HappyMix.Application.Abstractions.Inventory.InventorySnapshot(P(person), date,
                        Value(HappyMix.Application.Abstractions.Inventory.InventoryGame.Cs2), Value(HappyMix.Application.Abstractions.Inventory.InventoryGame.Dota2)),
                        stoppingToken);
                }
            }
            foreach (var item in PreviewSteamMarket.Catalog.Where(item => item.Marketable && item.Price > 0.1m))
                await inventory.SavePriceAsync(new HappyMix.Application.Abstractions.Inventory.MarketPrice(item.Game, item.Name,
                    PreviewSteamMarket.PriceOn(item.Name, item.Price, today), now.AddHours(-random.Next(1, 20))), stoppingToken);
            foreach (int person in new[] { 1, 3, 7 })
                await inventory.SetSharedAsync(P(person), true, stoppingToken);
            await inventory.SaveRatesAsync(new HappyMix.Application.Abstractions.Inventory.ExchangeRates(0.958076m, 41.82m, now), stoppingToken);
            await inventory.SetCurrencyAsync(P(3), HappyMix.Application.Abstractions.Inventory.InventoryCurrency.Uah, stoppingToken);
            await inventory.SaveWatchAsync(new HappyMix.Application.Abstractions.Inventory.PriceWatch(Guid.NewGuid(), P(0), Guild,
                HappyMix.Application.Abstractions.Inventory.InventoryGame.Cs2, "AWP | Asiimov (Field-Tested)", 120m, now, null), stoppingToken);
            await inventory.SaveWatchAsync(new HappyMix.Application.Abstractions.Inventory.PriceWatch(Guid.NewGuid(), P(0), Guild,
                HappyMix.Application.Abstractions.Inventory.InventoryGame.Dota2, "Golden Basher Blades", 20m, now, null), stoppingToken);
        }

        // Parcels in every state; two have the phone, so they show what is inside.
        var parcels = services.GetRequiredService<HappyMix.Application.Abstractions.Parcels.IParcelStore>();
        if (await parcels.AccessAsync(P(0), stoppingToken) is null && (await parcels.ListAsync(P(0), stoppingToken)).Count == 0)
        {
            Seeding();
            var send = services.GetRequiredService<MediatR.ISender>();
            foreach (var (number, label, phone) in new (string, string?, string?)[]
                     { ("20450100000015", "New keyboard", "0501234567"), ("20450100000022", null, "0501234567"), ("20450100000034", "Gift for Anna", null), ("20450100000046", "Books", null) })
                await send.Send(new HappyMix.Application.Parcels.AddParcelCommand(P(0), Guild, number, label, phone), stoppingToken);
        }

        // Someone on vacation now, someone soon, and a celebration of the server's own.
        var calendar = services.GetRequiredService<HappyMix.Application.Abstractions.Calendar.ICalendarStore>();
        if ((await calendar.CelebrationsAsync(Guild, stoppingToken)).Count == 0)
        {
            Seeding();
            var day = DateOnly.FromDateTime(now.UtcDateTime);
            await calendar.SaveCelebrationAsync(new(Guid.NewGuid(), Guild, P(1), "HappyMix birthday", "The day our server opened.", day.Month, Math.Min(day.Day, 28), null), stoppingToken);
            await calendar.SaveVacationAsync(new(Guid.NewGuid(), Guild, P(2), day.AddDays(-2), day.AddDays(5), "Carpathians"), stoppingToken);
            await calendar.SaveVacationAsync(new(Guid.NewGuid(), Guild, P(6), day.AddDays(12), day.AddDays(25), null), stoppingToken);
        }

        // Places in and around Kharkiv with visits, one of them far away.
        var places = services.GetRequiredService<HappyMix.Application.Abstractions.Places.IPlaceStore>();
        if ((await places.PlacesAsync(Guild, stoppingToken)).Count == 0)
        {
            Seeding();
            var day = DateOnly.FromDateTime(now.UtcDateTime);
            foreach (var (name, kind, price, latitude, longitude, visits) in new (string, PlaceKind, int?, double, double, (int Who, int Days, int Stars, string? Text, int[] With)[])[]
                     {
                         ("Coffee on Sumska", PlaceKind.Cafe, 1, 49.99885, 36.23391, [(1, 3, 5, "The best raf in town, and quiet in the morning.", [0, 2]), (2, 20, 4, null, [])]),
                         ("Shevchenko Garden", PlaceKind.Nature, null, 50.00242, 36.23256, [(0, 12, 5, "We walked here after the tournament.", [1, 3, 4])]),
                         ("Pizza by the Opera", PlaceKind.Restaurant, 2, 50.00065, 36.23148, [(3, 30, 3, "Good pizza, slow service.", [0])]),
                         ("Old Hem", PlaceKind.Pub, 3, 49.99132, 36.23102, [(4, 45, 4, "Rock music all night.", [])]),
                         ("Lviv", PlaceKind.City, 2, 49.84190, 24.03160, [(0, 120, 5, "Three days are not enough.", [2])])
                     })
            {
                var place = new Place(Guid.NewGuid(), Guild, P(visits[0].Who), name, kind, price, latitude, longitude);
                await places.SavePlaceAsync(place, stoppingToken);
                foreach (var visit in visits)
                    await places.SaveVisitAsync(new(Guid.NewGuid(), place.Id, P(visit.Who), day.AddDays(-visit.Days), visit.Stars, visit.Text, visit.With.Select(P).ToArray()), stoppingToken);
            }
        }

        // A crew for Barotrauma without anyone whose first job is to guard it.
        var crew = services.GetRequiredService<HappyMix.Application.Abstractions.Barotrauma.ICrewStore>();
        if ((await crew.MembersAsync(Guild, stoppingToken)).Count == 0)
        {
            Seeding();
            foreach (var (who, jobs) in new (int, CrewJob[])[]
                     {
                         (0, [CrewJob.Captain, CrewJob.SecurityOfficer]), (1, [CrewJob.MedicalDoctor]), (3, [CrewJob.Engineer, CrewJob.Mechanic]),
                         (4, [CrewJob.Mechanic]), (6, [CrewJob.Assistant, CrewJob.MedicalDoctor])
                     })
                await crew.SetJobsAsync(Guild, P(who), jobs, stoppingToken);
        }

        // The mods everyone should have: the server's and one group's.
        var mods = services.GetRequiredService<IModStore>();
        if ((await mods.CountsAsync(Guild, stoppingToken)).Count == 0)
        {
            Seeding();
            var list = new ModListKey(Guild, null);
            string[] modIds = PreviewWorkshop.Mods.Take(6).Select(mod => mod.Id).ToArray();
            await mods.AddAsync(list, modIds.Select((id, index) => new ListedMod(id, P(index % 3), now.AddDays(-9 + index))).ToArray(), stoppingToken);
            await mods.SetCollectionAsync(list, new WorkshopPack(PreviewWorkshop.Collection, modIds[..5], now), stoppingToken);
            foreach (int who in new[] { 0, 1, 3, 4, 6 })
                await mods.SetOwnedAsync(Guild, P(who), modIds.Where((_, index) => index < 6 - who).ToArray(), [], stoppingToken);
            foreach (var (mod, who, yes) in new[] { (0, 0, true), (0, 1, true), (0, 3, true), (2, 1, true), (4, 0, true), (4, 3, false), (5, 6, false) })
                await mods.VoteAsync(list, modIds[mod], P(who), yes, stoppingToken);
            await mods.AddNoteAsync(list, new ModNote(Guid.NewGuid(), modIds[4], P(3), "Too hard for new people. Next campaign?", now.AddDays(-2)), stoppingToken);
            await mods.AddNoteAsync(list, new ModNote(Guid.NewGuid(), modIds[4], P(0), "Let's try it on Friday and see.", now.AddDays(-1)), stoppingToken);
        }

        // Streaks of the first two people: one goes on, one has its reminders off.
        var streaks = services.GetRequiredService<HappyMix.Application.Abstractions.Streaks.IStreakStore>();
        for (int who = 0; who < 2; who++)
        {
            if ((await streaks.ListAsync(Guild, P(who), stoppingToken)).Count > 0)
                continue;
            Seeding();
            var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, HappyMix.Application.Guilds.LocalTimes.FindZone("Europe/Kyiv")!).DateTime);
            var tiktok = new Streak(Guid.NewGuid(), Guild, P(who), "TikTok", 18 * 60, 60, StreakTarget.Message, null, true, 40, day.AddDays(-9));
            await streaks.SaveAsync(tiktok, stoppingToken);
            for (int back = 9; back > 0; back--)
                await streaks.SetDayAsync(tiktok.Id, day.AddDays(-back), true, stoppingToken);
            var duolingo = new Streak(Guid.NewGuid(), Guild, P(who), "Duolingo", 9 * 60 + 30, 0, StreakTarget.App, null, false, 0, day.AddDays(-6));
            await streaks.SaveAsync(duolingo, stoppingToken);
            foreach (int back in new[] { 6, 5, 3 })
                await streaks.SetDayAsync(duolingo.Id, day.AddDays(-back), true, stoppingToken);
        }

        // The item catalog for the game item search: every catalog item held again (with Steam's tags) and named in all
        // three languages. Also fills a preview database seeded before the catalog existed.
        if ((await inventory.CatalogAsync("en", stoppingToken)).Tags.Count == 0)
        {
            Seeding();
            foreach (int person in new[] { 0, 1, 3, 4, 7 })
            {
                string steamId = (76561198000100000L + person).ToString(System.Globalization.CultureInfo.InvariantCulture);
                if (PreviewSteamMarket.IsPrivate(steamId))
                    continue;
                foreach (var game in HappyMix.Application.Inventory.InventoryValuation.Games)
                {
                    var items = PreviewSteamMarket.Holdings(steamId, game).Select(holding => PreviewSteamMarket.Item(steamId, holding)).ToArray();
                    await inventory.SaveScanAsync(new HappyMix.Application.Abstractions.Inventory.InventoryScan(steamId, game,
                        HappyMix.Application.Abstractions.Inventory.InventoryStatus.Ok, now.AddHours(-2 - person), items.Sum(item => item.Count)), items, stoppingToken);
                }
            }
            foreach (var game in HappyMix.Application.Inventory.InventoryValuation.Games)
            {
                var entries = PreviewSteamMarket.Catalog.Where(entry => entry.Game == game).ToArray();
                foreach (string language in new[] { "en", "uk", "ru" })
                    await inventory.SaveCatalogAsync(game, language,
                        entries.Select(entry => new HappyMix.Application.Abstractions.Inventory.InventoryItem("", game, entry.Name, entry.NameIn(language), null, 1,
                            entry.Marketable) { Tags = entry.Tags }).ToArray(),
                        PreviewSteamMarket.TagNames(entries, language), stoppingToken);
            }
            var priced = (await inventory.PricesAsync(stoppingToken)).Select(price => (price.Game, price.MarketHashName)).ToHashSet();
            var today = DateOnly.FromDateTime(now.UtcDateTime);
            foreach (var item in PreviewSteamMarket.Catalog.Where(item => item.Marketable && item.Price > 0.1m && !priced.Contains((item.Game, item.Name))))
                await inventory.SavePriceAsync(new HappyMix.Application.Abstractions.Inventory.MarketPrice(item.Game, item.Name,
                    PreviewSteamMarket.PriceOn(item.Name, item.Price, today), now.AddHours(-random.Next(1, 20))), stoppingToken);
        }

        // What items cost on the days before, also in a preview database from before that was kept.
        var pricedItems = PreviewSteamMarket.Catalog.Where(item => item.Marketable && item.Price > 0.1m).ToArray();
        var thisDay = DateOnly.FromDateTime(now.UtcDateTime);
        var known = (await inventory.PriceDaysAsync(pricedItems.Select(item => item.Name).ToArray(), thisDay.AddDays(-40), stoppingToken))
            .Where(day => day.Day < thisDay.AddDays(-7)).Select(day => (day.Game, day.MarketHashName)).ToHashSet();
        foreach (var item in pricedItems.Where(item => !known.Contains((item.Game, item.Name))))
        {
            Seeding();
            // One for each period of the page; the last one is the current price.
            foreach (int day in new[] { 31, 8, 2, 0 })
                await inventory.SavePriceAsync(new HappyMix.Application.Abstractions.Inventory.MarketPrice(item.Game, item.Name,
                    PreviewSteamMarket.PriceOn(item.Name, item.Price, thisDay.AddDays(-day)), now.AddDays(-day)), stoppingToken);
        }

        // CSFloat's prices by float. The inventory job starts minutes later and asks for one every two seconds, so pages (and
        // the browser tests) would have none until then.
        foreach (var due in await inventory.DueFloatPricesAsync(now.AddDays(-1), int.MaxValue, stoppingToken))
        {
            decimal? price = PreviewSteamMarket.ListingPrice(due.MarketHashName, due.Wear);
            await inventory.SaveFloatPriceAsync(due with { Price = price, ListingId = price is null ? null : "1", CheckedAt = now }, stoppingToken);
        }

        // Last, as it's the slow part.
        var activity = services.GetRequiredService<IActivityStore>();
        if ((await activity.MembersAsync(Guild, null, stoppingToken)).Count == 0)
        {
            Seeding();
            // A month of activity: evenings in voice and some messages.
            ulong[] voice = [PreviewWorld.CsVoice, PreviewWorld.DotaVoice, PreviewWorld.CinemaVoice, PreviewWorld.LobbyVoice];
            for (int day = 30; day >= 1; day--)
                foreach (var (person, index) in people.Select((person, index) => (person, index)))
                {
                    if (random.NextDouble() < 0.35)
                        continue;
                    var start = now.Date.AddDays(-day).AddHours(18 + random.Next(4)).AddMinutes(random.Next(60));
                    var from = new DateTimeOffset(start, TimeSpan.Zero);
                    ulong channel = voice[(index + day) % voice.Length];
                    var until = from.AddMinutes(20 + random.Next(200));
                    await activity.AddVoiceAsync(Guild, person, channel, from, until, stoppingToken);
                    await activity.AddChannelVoiceAsync(Guild, channel, from, until, stoppingToken);
                    for (int message = random.Next(25); message > 0; message--)
                        await activity.AddMessageAsync(Guild, person, PreviewWorld.GeneralChannel, from.AddMinutes(random.Next(240)), stoppingToken);
                }
        }
        // Voice heat maps: four steady weeks for Dmytro (who fills in no hours) and for you (Oleh), and a few days for Anna.
        var voiceHabits = services.GetRequiredService<IVoiceHabitStore>();
        if ((await voiceHabits.MembersAsync(now.AddDays(-60), stoppingToken)).Count == 0)
        {
            Seeding();
            (ulong User, int Days, DayOfWeek[] On, int From, int To)[] habits =
            [
                (900_000_000_000_000_106, 28, [DayOfWeek.Monday, DayOfWeek.Wednesday, DayOfWeek.Friday], 17, 20),
                (PreviewWorld.DefaultUser, 28, [DayOfWeek.Tuesday, DayOfWeek.Thursday, DayOfWeek.Saturday], 18, 22),
                (900_000_000_000_000_102, 6, [DayOfWeek.Monday, DayOfWeek.Tuesday, DayOfWeek.Wednesday, DayOfWeek.Thursday], 16, 18)
            ];
            var minutes = new List<VoiceMinutes>();
            foreach (var (user, days, on, from, to) in habits)
                for (int day = days; day >= 1; day--)
                {
                    var date = now.UtcDateTime.Date.AddDays(-day);
                    if (on.Contains(date.DayOfWeek))
                        for (int hour = from; hour < to; hour++)
                            minutes.Add(new VoiceMinutes(Guild, user, new DateTimeOffset(date.AddHours(hour), TimeSpan.Zero), 30 + random.Next(31)));
                }
            await voiceHabits.AddMinutesAsync(minutes, stoppingToken);
        }
        await SeedLineupsAsync(people, now, stoppingToken);
        if (await SeedSoundpadAsync(now, stoppingToken))
            Seeding();
        if (await SeedHomeAsync(sender, ids, people, now, stoppingToken))
            Seeding();
        if (await SeedWeekAsync(people, now, stoppingToken))
            Seeding();
        // After the week, which is skipped once anyone has time in games.
        if (await SeedLibraryAsync(P(0), now, stoppingToken))
            Seeding();
        // Looks these titles, hours and messages have earned.
        await sender.Send(new HappyMix.Application.Looks.AwardLooksCommand(Guild, people), stoppingToken);
        if (seeded)
            LogSeeded(logger);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Preview: filling the empty preview database with sample data")]
    private static partial void LogSeeding(ILogger logger);

    [LoggerMessage(Level = LogLevel.Information, Message = "Preview: sample data ready")]
    private static partial void LogSeeded(ILogger logger);
}
