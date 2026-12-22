using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Application.Activity;
using HappyMix.Application.Events;
using HappyMix.Application.Guilds;
using HappyMix.Application.Home;
using HappyMix.Application.Polls;
using MediatR;

namespace HappyMix.Bot.Preview;

internal sealed partial class PreviewSeeder
{
    /// <summary>The soundpad, on, with a few sounds. The preview has no real audio (see PreviewVoice).</summary>
    private async Task<bool> SeedSoundpadAsync(DateTimeOffset now, CancellationToken cancellationToken)
    {
        var soundpad = services.GetRequiredService<ISoundpadStore>();
        if ((await soundpad.SoundsAsync(Guild, cancellationToken)).Count > 0)
            return false;
        await soundpad.SaveSettingsAsync(new SoundpadSettings(Guild, true), cancellationToken);
        (string Name, int Price, string Emoji)[] sounds =
        [
            ("Air horn", 5, "📣"), ("Sad trombone", 5, "🎺"), ("Drum roll", 0, "🥁"), ("Applause", 0, "👏"), ("Crickets", 3, "🦗"), ("Victory", 10, "🏆"),
            ("Doorbell", 2, "🔔")
        ];
        foreach (var (index, (name, price, emoji)) in sounds.Index())
            await soundpad.AddSoundAsync(new Sound(Guid.NewGuid(), Guild, name, price, 100, true, 2000, PreviewWorld.DefaultUser, now, sounds.Length - index, emoji),
                [0], cancellationToken);
        return true;
    }

    private const string Kyiv = "Europe/Kyiv";

    /// <summary>This week's activity, last weeks' titles, birthdays and games members want to play. Added once a week, for Members and the leaderboard.</summary>
    private async Task<bool> SeedWeekAsync(ulong[] people, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, TimeZoneInfo.FindSystemTimeZoneById(Kyiv)).Date);
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        var leaderboard = services.GetRequiredService<ILeaderboardStore>();
        if ((await leaderboard.GameTimeAsync(people, monday, cancellationToken)).Count > 0)
            return false;

        var activity = services.GetRequiredService<IActivityStore>();
        string[] played = ["Counter-Strike 2", "Dota 2", "Baldur's Gate 3", "Deep Rock Galactic"];
        for (int person = 0; person < 9; person++)
        {
            var start = now.AddMinutes(-60 - person * 5 % 9 * 25);
            await activity.AddVoiceAsync(Guild, people[person], PreviewWorld.CsVoice, start, now.AddMinutes(-5), cancellationToken);
            for (int message = 0; message < 8 + person * 5 % 17; message++)
                await activity.AddMessageAsync(Guild, people[person], PreviewWorld.GeneralChannel, now.AddMinutes(-message), cancellationToken);
            await leaderboard.AddGameTimeAsync(people[person], played[person % played.Length], start, now.AddMinutes(-10), 0, cancellationToken);
        }
        (int WeeksAgo, LeaderboardKind Kind, int Person, string Value)[] titles =
        [
            (1, LeaderboardKind.Voice, 1, "68400"), (1, LeaderboardKind.Messages, 4, "412"), (1, LeaderboardKind.Games, 2, "93600"), (1, LeaderboardKind.DotaWinrate, 3, "64/25"),
            (2, LeaderboardKind.Voice, 1, "57600"), (2, LeaderboardKind.Messages, 8, "388"), (2, LeaderboardKind.Games, 5, "79200")
        ];
        foreach (var (weeksAgo, kind, person, value) in titles)
            await leaderboard.AwardAsync(new MemberTitle(Guild, people[person], kind.ToString(), monday.AddDays(-7 * weeksAgo), value, now), cancellationToken);

        // Not Oleh's or Anna's: those are for trying the page.
        var birthdays = services.GetRequiredService<IBirthdayStore>();
        foreach (var (person, days) in new[] { (6, 2), (3, 0), (9, 19), (5, 74), (10, 160) })
            if (await birthdays.GetAsync(people[person], cancellationToken) is null)
                await birthdays.SaveAsync(new Birthday(people[person], today.AddDays(days).Month, today.AddDays(days).Day), cancellationToken);

        var games = services.GetRequiredService<IPlayerGameStore>();
        (string Name, string App, int[] Want, int[] Can, int[] Wont)[] lists =
        [
            ("Counter-Strike 2", "730", [2, 5, 7], [3, 6], [4]), ("Dota 2", "570", [3, 8], [2, 7, 9], [6]), ("Deep Rock Galactic", "548430", [4, 6, 9, 10], [2], []),
            ("Baldur's Gate 3", "1086940", [6], [4, 10], []), ("Helldivers 2", "553850", [5, 7], [], [3, 8]), ("Stardew Valley", "413150", [], [4, 6], [])
        ];
        var saved = (await games.ListForAsync(people)).Select(game => (game.UserId, game.Key)).ToHashSet();
        await games.SaveManyAsync(lists.SelectMany(game => Answers(game.Want, GamePreference.Want).Concat(Answers(game.Can, GamePreference.Can)).Concat(Answers(game.Wont, GamePreference.Wont))
            .Select(answer => new PlayerGame(people[answer.Person], $"steam:{game.App}", game.Name, "steam", game.App, answer.Preference, false, null, null, now)))
            .Where(game => !saved.Contains((game.UserId, game.Key))).ToArray());
        return true;

        static IEnumerable<(int Person, GamePreference Preference)> Answers(int[] who, GamePreference preference) => who.Select(person => (person, preference));
    }

    /// <summary>The sample admin's Steam library with marks, and time in games. Added once, so that removed games stay removed.</summary>
    private async Task<bool> SeedLibraryAsync(ulong user, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var games = services.GetRequiredService<IPlayerGameStore>();
        if (await games.GetSteamAsync(user) is not { ImportedAt: null } account || (await games.ListAsync(user)).Any(game => game.FromSteam))
            return false;
        (string Name, string App, GamePreference Mark, int Hours, int Recent)[] library =
        [
            ("Dota 2", "570", GamePreference.Want, 1840, 960), ("Counter-Strike 2", "730", GamePreference.Want, 1215, 410), ("Baldur's Gate 3", "1086940", GamePreference.Want, 164, 300),
            ("Deep Rock Galactic", "548430", GamePreference.Want, 92, 0), ("Helldivers 2", "553850", GamePreference.Can, 58, 45), ("Rust", "252490", GamePreference.Wont, 310, 0),
            ("Stardew Valley", "413150", GamePreference.Can, 76, 0), ("Portal 2", "620", GamePreference.Can, 19, 0), ("Factorio", "427520", GamePreference.Want, 233, 0),
            ("Terraria", "105600", GamePreference.Can, 141, 0), ("Left 4 Dead 2", "550", GamePreference.Can, 67, 0), ("Hades", "1145360", GamePreference.Can, 48, 0),
            ("The Witcher 3: Wild Hunt", "292030", GamePreference.Can, 112, 0), ("PUBG: BATTLEGROUNDS", "578080", GamePreference.Wont, 204, 0), ("Valheim", "892970", GamePreference.Can, 0, 0)
        ];
        await games.SaveManyAsync([.. library.Select(game => new PlayerGame(user, $"steam:{game.App}", game.Name, "steam", game.App, game.Mark, true, game.Hours * 60, game.Recent, now)),
            new PlayerGame(user, "name:board games on friday", "Board games on Friday", null, null, GamePreference.Want, false, null, null, now)]);
        await games.SaveSteamAsync(account with { ImportedAt = now });
        var leaderboard = services.GetRequiredService<ILeaderboardStore>();
        foreach (var (name, daysAgo, minutes, sources) in new[] { ("Dota 2", 0, 130, 3), ("Dota 2", 3, 260, 3), ("Counter-Strike 2", 1, 95, 1), ("Baldur's Gate 3", 9, 240, 1), ("Minecraft", 12, 75, 2) })
            await leaderboard.AddGameTimeAsync(user, name, now.AddDays(-daysAgo).AddMinutes(-minutes), now.AddDays(-daysAgo), sources, cancellationToken);
        await services.GetRequiredService<HappyMix.Application.Abstractions.Live.IPlayTimelineStore>().SaveNowAsync(new(user, "Dota 2",
            HappyMix.Application.Abstractions.Live.PlaySources.Steam | HappyMix.Application.Abstractions.Live.PlaySources.Discord, now.AddMinutes(-48), now));
        return true;
    }

    /// <summary>
    /// What Home shows and what runs out with time. Every start adds it again when nothing waits for the sample admin's answer:
    /// an invitation for this evening, two votes and a join request; free hours for tonight and clips.
    /// </summary>
    private async Task<bool> SeedHomeAsync(ISender sender, Dictionary<string, Guid> groups, ulong[] people, DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var admin = new GroupActor(Guild, PreviewWorld.DefaultUser, true);
        // Pictures of the clips' games; the real ones are looked up with the first clip of a game.
        var pictures = services.GetRequiredService<IClipStore>();
        foreach (var (game, app) in new[] { ("counter-strike-2", 730), ("dota-2", 570) })
            if (!await pictures.HasGameArtAsync(game, cancellationToken))
                await pictures.SetGameArtAsync(game, $"https://cdn.akamai.steamstatic.com/steam/apps/{app}/header.jpg", now, cancellationToken);
        var needs = (await sender.Send(new GetHomeNeedsQuery(admin), cancellationToken)).Value;
        // A new database has a few answers waiting already, but no clips.
        bool waiting = needs is not null && needs.Invitations.Count + needs.Votes.Count + needs.JoinRequests.Count > 0;
        if (needs is null || (waiting && await services.GetRequiredService<IClipStore>().ExistsAsync(Guild, "preview1", cancellationToken)))
            return false;

        var local = TimeZoneInfo.ConvertTime(now, TimeZoneInfo.FindSystemTimeZoneById(Kyiv));
        var evening = DateOnly.FromDateTime(local.Hour < 20 ? local.Date : local.Date.AddDays(1));
        var dota = new GroupActor(Guild, people[3], false);
        await sender.Send(new CreateEventCommand(Guild, people[3], Guid.NewGuid(), groups["Dota squad"], [], "Dota 5-stack", null, evening, "21:00", "23:30",
            Kyiv, Kyiv, EventRecurrence.Once, [], null), cancellationToken);
        string[] films = ["Dune: Part Two", "Spirited Away", "The Thing"], maps = ["Mirage", "Nuke", "Anubis", "Ancient"];
        await VoteAsync(new CreatePollCommand(new GroupActor(Guild, people[4], false), groups["Anime club"], "What do we watch on Friday?", films, false,
            TimeSpan.FromHours(20), [], false, Guid.NewGuid()), [(6, 0), (8, 0), (11, 1)]);
        await VoteAsync(new CreatePollCommand(new GroupActor(Guild, people[1], false), groups["CS Friday stack"], "Which maps should we practise?", maps, true,
            TimeSpan.FromDays(2), [], false, Guid.NewGuid()), [(2, 1), (5, 2)]);
        await sender.Send(new SetGroupOpenCommand(new GroupActor(Guild, people[0], false), groups["CS Friday stack"], true), cancellationToken);
        await sender.Send(new RequestToJoinGroupCommand(new GroupActor(Guild, people[8], false), groups["CS Friday stack"]), cancellationToken);

        // Tonight's free hours, in the server's time zone.
        var midnight = new DateTimeOffset(local.Date, local.Offset);
        foreach (var (person, from, to) in new[] { (1, 19, 23), (3, 20, 24), (5, 18, 22), (7, 20, 23) })
            await sender.Send(new SaveAvailabilityCommand(Guild, people[person], null, midnight.AddHours(from), midnight.AddHours(to)), cancellationToken);

        var clips = services.GetRequiredService<IClipStore>();
        (string Id, string Game, string Name, int Person, int Hours, int Seconds)[] made =
        [
            ("preview1", "counter-strike-2", "Counter-Strike 2", 1, 5, 42), ("preview2", "dota-2", "Dota 2", 3, 21, 30),
            ("preview3", "counter-strike-2", "Counter-Strike 2", 2, 30, 18), ("preview4", "league-of-legends", "League of Legends", 5, 52, 65),
            ("preview5", "counter-strike-2", "Counter-Strike 2", 0, 75, 27), ("preview6", "dota-2", "Dota 2", 10, 98, 51)
        ];
        ulong messageId = PreviewWorld.GuildId + 5_000;
        foreach (var (id, game, name, person, hours, seconds) in made)
            await clips.AddAsync(new OutplayedClip(Guild, id, game, name, $"https://outplayed.tv/{game}/{id}", PreviewWorld.GeneralChannel,
                PreviewWorld.GeneralChannel, messageId++, people[person], now.AddHours(-hours), null, null, seconds), cancellationToken);
        return true;

        async Task VoteAsync(CreatePollCommand poll, (int Person, int Option)[] votes)
        {
            if ((await sender.Send(poll, cancellationToken)) is not { IsSuccess: true, Value: var id })
                return;
            foreach (var (person, option) in votes)
                await sender.Send(new VotePollCommand(new GroupActor(Guild, people[person], false), id, [option]), cancellationToken);
        }
    }
}
