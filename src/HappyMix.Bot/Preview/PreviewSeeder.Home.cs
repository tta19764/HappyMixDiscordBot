using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Abstractions.Events;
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

    /// <summary>
    /// What Home shows and what runs out with time. Every start adds it again when nothing waits for the sample admin's answer:
    /// an invitation for this evening, two votes and a join request; free hours for tonight, this week's activity, clips, a
    /// birthday and weekly titles.
    /// </summary>
    private async Task<bool> SeedHomeAsync(ISender sender, Dictionary<string, Guid> groups, ulong[] people, DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var admin = new GroupActor(Guild, PreviewWorld.DefaultUser, true);
        var needs = (await sender.Send(new GetHomeNeedsQuery(admin), cancellationToken)).Value;
        if (needs is null || needs.Invitations.Count + needs.Votes.Count + needs.JoinRequests.Count > 0)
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

        // Since Monday: voice, messages and games, so the week's leaderboard isn't empty early in the week.
        var activity = services.GetRequiredService<IActivityStore>();
        var leaderboard = services.GetRequiredService<ILeaderboardStore>();
        for (int person = 0; person < 6; person++)
        {
            var start = now.AddMinutes(-60 - person * 25);
            await activity.AddVoiceAsync(Guild, people[person], PreviewWorld.CsVoice, start, now.AddMinutes(-5), cancellationToken);
            for (int message = 0; message < 8 + person * 5 % 17; message++)
                await activity.AddMessageAsync(Guild, people[person], PreviewWorld.GeneralChannel, now.AddMinutes(-message), cancellationToken);
            await leaderboard.AddGameTimeAsync(people[person], person % 2 == 0 ? "Counter-Strike 2" : "Dota 2", start, now.AddMinutes(-10), 0, cancellationToken);
        }
        var monday = evening.AddDays(-(((int)evening.DayOfWeek + 6) % 7) - 7);
        await leaderboard.AwardAsync(new MemberTitle(Guild, people[1], nameof(LeaderboardKind.Voice), monday, "68400", now), cancellationToken);
        await leaderboard.AwardAsync(new MemberTitle(Guild, people[3], nameof(LeaderboardKind.DotaWinrate), monday, "64/25", now), cancellationToken);

        var birthday = evening.AddDays(2);
        await services.GetRequiredService<IBirthdayStore>().SaveAsync(new Birthday(people[6], birthday.Month, birthday.Day), cancellationToken);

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
