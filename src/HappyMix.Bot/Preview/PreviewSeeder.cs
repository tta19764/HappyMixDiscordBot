using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Events;
using HappyMix.Application.Guilds;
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

        var coins = services.GetRequiredService<ICoinStore>();
        if (!(await coins.GetSettingsAsync(Guild, stoppingToken)).Enabled)
        {
            Seeding();
            // Coins: on, a shop with two roles, some earnings and a penalty.
            await coins.SaveSettingsAsync(new CoinSettings(Guild, true, PenaltyChannelId: PreviewWorld.PenaltyChannel), stoppingToken);
            await coins.SetShopRoleAsync(Guild, PreviewWorld.ExtraRoles[0].Id, 20, stoppingToken);
            await coins.SetShopRoleAsync(Guild, PreviewWorld.ExtraRoles[1].Id, 60, stoppingToken);
            foreach (var person in people)
                await coins.AddAsync(Guild, person, 100 + random.Next(1500), "activity", null, null, now.AddDays(-2), false, stoppingToken);
            await coins.TakeUpToAsync(Guild, P(7), 150, "penalty", "Spamming #general", P(0), now.AddDays(-1), stoppingToken);
        }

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
            await sender.Send(new AddGroupGameCommand(dotaOrganizer, ids["Dota squad"], "League of Legends", null, GroupGame.IgdbProvider, "115"), stoppingToken);
            (int Person, string RiotId)[] linked =
            [
                (0, "HappyMid#EUW"), (0, "MixSmurf#EUW"), (2, "JungleDiff#EUW"), (5, "Supportive#EUW"), (6, "BotLaneKing#EUW"), (3, "Ancient#EUW"),
                (10, "Roshan#EUW")
            ];
            foreach (int person in linked.Select(item => item.Person).Distinct())
                await sender.Send(new Application.Stats.SetStatsSharingCommand(P(person), true, Guild), stoppingToken);
            foreach (var (person, riotId) in linked)
                await sender.Send(new Application.Players.LinkRiotCommand(P(person), riotId, "euw1", Guild), stoppingToken);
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
        if (seeded)
            LogSeeded(logger);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Preview: filling the empty preview database with sample data")]
    private static partial void LogSeeding(ILogger logger);

    [LoggerMessage(Level = LogLevel.Information, Message = "Preview: sample data ready")]
    private static partial void LogSeeded(ILogger logger);
}
