using HappyMix.Application;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Activity;
using HappyMix.Application.Guilds;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Activity;

/// <summary>The voice heat map: weighing minutes, mutes, steady patterns, suggestions and the "usually in voice" guess.</summary>
public sealed class VoiceHabitsTests
{
    private const ulong Guild = 1, Ann = 10, Bob = 11, Admin = 99;
    // A Thursday at noon.
    private static readonly DateTimeOffset Now = new(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);

    /// <summary>Two hours on Monday and Wednesday evenings (20:00–22:00 UTC) for the last <paramref name="days"/> days.</summary>
    private static List<VoiceMinutes> Evenings(ulong user, int days, double minutes = 60)
    {
        var list = new List<VoiceMinutes>();
        for (var day = Now.UtcDateTime.Date.AddDays(-days); day < Now.UtcDateTime.Date; day = day.AddDays(1))
            if (day.DayOfWeek is DayOfWeek.Monday or DayOfWeek.Wednesday)
                foreach (int hour in new[] { 20, 21 })
                    list.Add(new VoiceMinutes(Guild, user, new DateTimeOffset(day.AddHours(hour), TimeSpan.Zero), minutes));
        return list;
    }

    [Fact]
    public void MinutesAreWeighedByWhatTheMemberIsDoing()
    {
        Assert.Equal(1, VoiceHabits.Weight(deafened: false, withOthers: true, playing: false, streaming: false, workHour: true));
        Assert.Equal(1, VoiceHabits.Weight(false, false, playing: true, false, false));
        Assert.Equal(1, VoiceHabits.Weight(false, false, false, streaming: true, false));
        Assert.Equal(0.5, VoiceHabits.Weight(false, false, false, false, workHour: false)); // alone and quiet
        Assert.Equal(0, VoiceHabits.Weight(false, false, false, false, workHour: true)); // ...in marked work hours
        Assert.Equal(0, VoiceHabits.Weight(deafened: true, true, true, true, false));
    }

    [Fact]
    public void ShortMutesCountButLongOnesAreDropped()
    {
        var sampler = new VoiceSampler();
        var at = Now;
        sampler.Sample(Guild, Ann, at, false, 1);
        for (int minute = 1; minute <= 10; minute++)
            sampler.Sample(Guild, Ann, at.AddMinutes(minute), true, 1); // a 10-minute mute
        sampler.Sample(Guild, Ann, at.AddMinutes(11), false, 1);
        Assert.Equal(12, sampler.Take().Sum(item => item.Minutes));

        for (int minute = 0; minute <= 40; minute++)
            sampler.Sample(Guild, Bob, at.AddMinutes(minute), true, 1); // muted for 40 minutes: stepped away
        sampler.Sample(Guild, Bob, at.AddMinutes(41), false, 1);
        Assert.Equal(1, sampler.Take().Sum(item => item.Minutes));

        sampler.Sample(Guild, Ann, at, true, 0.5); // muted, then left voice soon after
        sampler.KeepOnly(new HashSet<(ulong, ulong)>());
        Assert.Equal(0.5, Assert.Single(sampler.Take()).Minutes);
    }

    [Fact]
    public void ASteadyPatternIsConsistentAndSuggestsWeeklyHours()
    {
        var early = VoiceHabits.Pattern(Evenings(Ann, 6), Now);
        Assert.True(early.HasData);
        Assert.False(early.Consistent); // under two weeks

        var steady = VoiceHabits.Pattern(Evenings(Ann, 21), Now);
        Assert.True(steady.Consistent);
        Assert.True(steady.Usual[(int)DayOfWeek.Monday * 24 + 20]);
        Assert.False(steady.Usual[(int)DayOfWeek.Monday * 24 + 19]);

        // Shown in the member's zone: 20:00 UTC is 22:00 at UTC+2.
        var kyiv = TimeZoneInfo.CreateCustomTimeZone("Test+2", TimeSpan.FromHours(2), "Test+2", "Test+2");
        var local = VoiceHabits.Local(steady, kyiv, Now);
        Assert.Equal(60, local[(int)DayOfWeek.Monday][22]);
        Assert.Equal(0, local[(int)DayOfWeek.Monday][20]);

        var suggested = VoiceHabits.Suggest(steady, TimeZoneInfo.Utc, "UTC", Now);
        Assert.Equal([(DayOfWeek.Monday, new TimeOnly(20, 0), new TimeOnly(22, 0)), (DayOfWeek.Wednesday, new TimeOnly(20, 0), new TimeOnly(22, 0))],
            suggested.Select(range => (range.Day, range.Start, range.End)));

        // Filled-in Saturday mornings: all of the voice time is outside them.
        var saturday = new[] { new WeeklyAvailability(DayOfWeek.Saturday, new TimeOnly(10, 0), new TimeOnly(12, 0), "UTC") };
        var differs = VoiceHabits.Compare(steady, saturday, Now)!;
        Assert.True(differs.Differs);
        Assert.Equal(1, differs.Outside);
        Assert.False(VoiceHabits.Compare(steady, suggested, Now)!.Differs);
        Assert.Null(VoiceHabits.Compare(early, saturday, Now));

        // Weeks that don't look alike aren't steady.
        var shifted = Evenings(Ann, 21).Where(item => Now - item.Hour > TimeSpan.FromDays(7))
            .Concat([new VoiceMinutes(Guild, Ann, Now.AddDays(-2).AddHours(-6), 60), new VoiceMinutes(Guild, Ann, Now.AddDays(-3).AddHours(-6), 60)]);
        Assert.False(VoiceHabits.Pattern(shifted, Now).Consistent);
    }

    [Fact]
    public void SuggestionsAreAskedAgainOnlyAfterAMonth()
    {
        Assert.True(VoiceHabits.ShouldNotify(null, Now));
        var sent = new VoiceSuggestion(Guild, Ann, Now.AddDays(-10), null);
        Assert.False(VoiceHabits.ShouldNotify(sent, Now));
        Assert.True(VoiceHabits.ShouldNotify(sent with { SuggestedAt = Now.AddDays(-31) }, Now));
        Assert.False(VoiceHabits.ShouldNotify(sent with { SuggestedAt = Now.AddDays(-40), DismissedAt = Now.AddDays(-5) }, Now));

        var differs = new VoiceComparison(0.9, 0, true);
        Assert.True(VoiceHabits.ShowSuggestion(differs, sent, Now));
        Assert.False(VoiceHabits.ShowSuggestion(differs, sent with { DismissedAt = Now.AddDays(-5) }, Now));
        Assert.True(VoiceHabits.ShowSuggestion(differs, sent with { DismissedAt = Now.AddDays(-31) }, Now));
        Assert.False(VoiceHabits.ShowSuggestion(differs with { Differs = false }, null, Now));
    }

    [Fact]
    public async Task BoardsGuessForMembersWithoutHoursAndSuggestionsCanBeTaken()
    {
        using var fixture = await Fixture.CreateAsync();
        var store = fixture.Voice;
        await store.AddMinutesAsync(Evenings(Ann, 21, 30));
        await store.AddMinutesAsync(Evenings(Ann, 21, 30)); // rows add up to the full hour
        await store.AddMinutesAsync(Evenings(Bob, 21));
        Assert.Equal(60, (await store.MinutesAsync(Guild, [Ann], Now.AddDays(-30)))[0].Minutes);

        // Bob filled in Saturday mornings; Ann filled in nothing.
        await fixture.Availability.ReplaceWeeklyDayAsync(Guild, Bob, DayOfWeek.Saturday, "UTC",
            [new WeeklyAvailability(DayOfWeek.Saturday, new TimeOnly(10, 0), new TimeOnly(12, 0), "UTC")]);
        var monday = new DateOnly(2026, 12, 14);
        var board = (await fixture.Sender.Send(new GetMembersAvailabilityQuery(Guild, [Ann, Bob], monday, "UTC"))).Value;
        var ann = board.Rows.Single(row => row.UserId == Ann);
        var guess = Assert.Single(ann.Ranges);
        Assert.Equal((AvailabilitySource.Voice, new TimeOnly(20, 0), new TimeOnly(22, 0), true), (guess.Source, guess.Start, guess.End, guess.Tentative));
        Assert.Empty(board.Rows.Single(row => row.UserId == Bob).Ranges); // has hours of their own: no guess
        Assert.Equal(0, board.FreeByHour[20]); // a guess isn't definite free time

        // Others see a steady pattern; an early one only the member and admins see.
        Assert.True((await fixture.Sender.Send(new GetVoiceHabitsQuery(Guild, Bob, false, Ann, "UTC"))).IsSuccess);
        await store.AddMinutesAsync([new VoiceMinutes(Guild, 12, Now.AddHours(-3), 60)]);
        Assert.True((await fixture.Sender.Send(new GetVoiceHabitsQuery(Guild, Bob, false, 12, "UTC"))).IsFailure);
        Assert.True((await fixture.Sender.Send(new GetVoiceHabitsQuery(Guild, Admin, true, 12, "UTC"))).IsSuccess);

        // Bob's Saturday hours differ: he gets one suggestion, not another for a month.
        var due = (await fixture.Sender.Send(new CheckVoiceSuggestionsCommand())).Value;
        Assert.Equal([(Guild, Bob)], due);
        Assert.Empty((await fixture.Sender.Send(new CheckVoiceSuggestionsCommand())).Value);
        var mine = (await fixture.Sender.Send(new GetVoiceHabitsQuery(Guild, Bob, false, Bob, "UTC"))).Value;
        Assert.True(mine.ShowSuggestion);

        Assert.Equal(2, (await fixture.Sender.Send(new ApplyVoiceSuggestionCommand(Guild, Bob, "UTC"))).Value);
        Assert.Equal([DayOfWeek.Monday, DayOfWeek.Wednesday], (await fixture.Availability.ListWeeklyAsync(Guild, Bob)).Select(range => range.Day).Order());
        Assert.False((await fixture.Sender.Send(new GetVoiceHabitsQuery(Guild, Bob, false, Bob, "UTC"))).Value.ShowSuggestion);

        // Work hours belong to the member and can be removed.
        Assert.Equal(2, (await fixture.Sender.Send(new AddVoiceWorkHoursCommand(Guild, Ann, [DayOfWeek.Monday, DayOfWeek.Tuesday], "09:00", "17:00", "UTC"))).Value);
        Assert.True((await fixture.Sender.Send(new AddVoiceWorkHoursCommand(Guild, Ann, [DayOfWeek.Monday], "09:00", "09:00", "UTC"))).IsFailure);
        var work = await store.WorkHoursAsync(Guild, Ann);
        Assert.True(VoiceHabits.InWorkHours(work, new DateTimeOffset(2026, 12, 14, 10, 0, 0, TimeSpan.Zero)));
        Assert.False(VoiceHabits.InWorkHours(work, new DateTimeOffset(2026, 12, 14, 18, 0, 0, TimeSpan.Zero)));
        await fixture.Sender.Send(new RemoveVoiceWorkHoursCommand(Guild, Ann, work[0].Id));
        Assert.Single(await store.WorkHoursAsync(Guild, Ann));
    }

    [Fact]
    public async Task WorkHoursAreNotAddedTwiceAndOverlapsBecomeOneRange()
    {
        using var fixture = await Fixture.CreateAsync();
        var store = fixture.Voice;
        async Task<Result<int>> Add(string start, string end, params DayOfWeek[] days) =>
            await fixture.Sender.Send(new AddVoiceWorkHoursCommand(Guild, Ann, days, start, end, "UTC"));
        async Task<string[]> Saved() =>
            (await store.WorkHoursAsync(Guild, Ann)).Select(hours => $"{hours.Day} {hours.Start:HH:mm}-{hours.End:HH:mm}").ToArray();

        Assert.Equal(1, (await Add("09:00", "18:00", DayOfWeek.Monday)).Value);
        Assert.Equal("Voice_WorkExists", (await Add("09:00", "18:00", DayOfWeek.Monday)).Error.Description);
        Assert.True((await Add("10:00", "12:00", DayOfWeek.Monday)).IsFailure);
        // Only the day without them is added.
        Assert.Equal(1, (await Add("09:00", "18:00", DayOfWeek.Monday, DayOfWeek.Tuesday)).Value);
        Assert.Equal(["Monday 09:00-18:00", "Tuesday 09:00-18:00"], await Saved());

        await Add("17:00", "20:00", DayOfWeek.Monday);
        await Add("22:00", "02:00", DayOfWeek.Monday);
        Assert.Equal(["Monday 09:00-20:00", "Monday 22:00-02:00", "Tuesday 09:00-18:00"], await Saved());
        await Add("20:00", "22:00", DayOfWeek.Monday);
        Assert.Equal(["Monday 09:00-02:00", "Tuesday 09:00-18:00"], await Saved());
    }

    private sealed class Fixture : IDisposable
    {
        public SqliteTestDatabase Database { get; private set; } = null!;
        private ServiceProvider application = null!;
        public ISender Sender => application.GetRequiredService<ISender>();
        public IVoiceHabitStore Voice => Database.Services.GetRequiredService<IVoiceHabitStore>();
        public IAvailabilityStore Availability => Database.Services.GetRequiredService<IAvailabilityStore>();

        public static async Task<Fixture> CreateAsync()
        {
            var fixture = new Fixture { Database = await SqliteTestDatabase.CreateAsync() };
            fixture.application = new ServiceCollection().AddLogging()
                .AddSingleton(fixture.Voice)
                .AddSingleton(fixture.Availability)
                .AddSingleton(fixture.Database.Services.GetRequiredService<IAccountLinkStore>())
                .AddSingleton(fixture.Database.Services.GetRequiredService<IGuildSettingsStore>())
                .AddSingleton<IClock>(new FixedClock())
                .AddApplication().BuildServiceProvider();
            return fixture;
        }

        public void Dispose()
        {
            application?.Dispose();
            Database?.Dispose();
        }
    }

    private sealed class FixedClock : IClock
    {
        public DateTimeOffset UtcNow => Now;
    }
}
