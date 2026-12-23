using System.Net;
using System.Text;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Parcels;
using HappyMix.Application.Parcels;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Infrastructure.Parcels;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace HappyMix.Application.Tests.Parcels;

public sealed class ParcelTests
{
    private const ulong Me = 1, Friend = 2, Guild = 100;
    private const string One = "20450000000001", Two = "20450000000002";

    [Theory]
    [InlineData(" 2045 0000 0000 01 ", "20450000000001")]
    [InlineData("np00000000123456npg", "NP00000000123456NPG")]
    [InlineData("2045000000000", null)]
    [InlineData("hello there", null)]
    [InlineData("20450000000001?", null)]
    [InlineData(null, null)]
    public void ReadsNumbers(string? text, string? number) => Assert.Equal(number, ParcelRules.Number(text));

    [Theory]
    [InlineData("050 123 45 67", "380501234567")]
    [InlineData("+38 (050) 123-45-67", "380501234567")]
    [InlineData("80501234567", "380501234567")]
    [InlineData("501234567", null)]
    [InlineData("+48 501 234 567", null)]
    [InlineData("050123456x", null)]
    public void ReadsPhones(string text, string? phone) => Assert.Equal(phone, ParcelRules.Phone(text));

    [Fact]
    public async Task TheSavedPhoneBringsDetailsAndSecretsAreNotKeptOpen()
    {
        using var fixture = await Fixture.CreateAsync();
        fixture.Tracker.Codes[One] = 5;
        Assert.False((await fixture.Sender.Send(new AddParcelCommand(Me, Guild, One, " Tea ", null))).Value.State.HasDetails);
        Assert.Equal("Parcels_Twice", (await fixture.Sender.Send(new AddParcelCommand(Me, Guild, One, null, null))).Error.Description);
        Assert.True((await fixture.Sender.Send(new SavePhoneCommand(Me, Guild, "050 123 45 67"))).IsSuccess);
        var mine = (await fixture.Sender.Send(new GetParcelsQuery(Me, Guild))).Value;
        var parcel = Assert.Single(mine.Parcels);
        Assert.Equal(("Tea", "Чай", 868.56m, "+380 •• ••• 45 67"), (parcel.Label, parcel.State.Contents, parcel.State.GoodsCost, mine.Phone));
        Assert.DoesNotContain("380501234567", (await fixture.Store.AccessAsync(Me))!.Phone, StringComparison.Ordinal);
        Assert.Empty((await fixture.Sender.Send(new GetParcelsQuery(Friend, Guild))).Value.Parcels);
        // Someone else can't touch it either.
        Assert.True((await fixture.Sender.Send(new RemoveParcelCommand(Friend, Guild, parcel.Id))).IsFailure);
    }

    [Fact]
    public async Task TellsEachStepOnceAndOnlyWhatWasAskedFor()
    {
        using var fixture = await Fixture.CreateAsync();
        fixture.Tracker.Codes[One] = 1;
        await fixture.Sender.Send(new AddParcelCommand(Me, Guild, One, null, null));
        Assert.Empty(await fixture.CheckAsync());
        fixture.Tracker.Codes[One] = 5;
        Assert.Equal(ParcelMessage.Moving, Assert.Single(await fixture.CheckAsync()).Message);
        fixture.Tracker.Codes[One] = 6;
        Assert.Empty(await fixture.CheckAsync());
        // Nova Poshta loses it for a moment: no news, and the last state stays.
        fixture.Tracker.Codes[One] = 3;
        Assert.Empty(await fixture.CheckAsync());
        Assert.Equal(ParcelPhase.Moving, (await fixture.Store.ListAsync(Me))[0].State.Phase);
        await fixture.Sender.Send(new SaveParcelNewsCommand(Me, Guild, ParcelNews.All & ~ParcelNews.Received, true, false));
        fixture.Tracker.Codes[One] = 8;
        var ready = Assert.Single(await fixture.CheckAsync());
        Assert.Equal((ParcelMessage.Ready, true, false), (ready.Message, ready.Dm, ready.Bell));
        fixture.Tracker.Codes[One] = 9;
        Assert.Empty(await fixture.CheckAsync());
        // Received ones aren't asked about again.
        int asked = fixture.Tracker.Questions.Count;
        Assert.Empty(await fixture.CheckAsync());
        Assert.Equal(asked, fixture.Tracker.Questions.Count);
    }

    [Fact]
    public async Task AKeyFindsParcelsAndSaysOnceWhenItStops()
    {
        using var fixture = await Fixture.CreateAsync();
        fixture.Tracker.Incoming[One] = FakeTracker.State(5, true);
        fixture.Tracker.Incoming["20450000000009"] = FakeTracker.State(9, true);
        Assert.Equal("Parcels_BadKey", (await fixture.Sender.Send(new ConnectParcelKeyCommand(Me, Guild, "short"))).Error.Description);
        Assert.Equal("Parcels_KeyRejected", (await fixture.Sender.Send(new ConnectParcelKeyCommand(Me, Guild, new string('f', 32)))).Error.Description);
        // The one already received isn't added.
        Assert.Equal(1, (await fixture.Sender.Send(new ConnectParcelKeyCommand(Me, Guild, FakeTracker.Key))).Value);
        Assert.DoesNotContain(FakeTracker.Key, (await fixture.Store.AccessAsync(Me))!.Key, StringComparison.Ordinal);

        fixture.Tracker.Incoming[Two] = FakeTracker.State(1, true);
        var found = Assert.Single(await fixture.CheckAsync());
        Assert.Equal((ParcelMessage.Found, Two), (found.Message, found.Parcel!.Number));
        // A removed one stays away though the key still lists it, until it is restored.
        await fixture.Sender.Send(new RemoveParcelCommand(Me, Guild, found.Parcel.Id));
        Assert.Empty(await fixture.CheckAsync());
        Assert.Single(await fixture.Store.ListAsync(Me));
        await fixture.Sender.Send(new RestoreParcelCommand(Me, Guild, found.Parcel.Id));
        Assert.Equal(2, (await fixture.Store.ListAsync(Me)).Count);

        fixture.Tracker.KeyStatus = ParcelAnswerStatus.Failed;
        Assert.Empty(await fixture.CheckAsync());
        fixture.Tracker.KeyStatus = ParcelAnswerStatus.KeyRejected;
        fixture.Tracker.Codes[One] = 7;
        fixture.Tracker.Codes[Two] = 1;
        // The parcels are followed by number from now on, and keep the details the key gave.
        Assert.Equal([ParcelMessage.KeyStopped, ParcelMessage.Ready], (await fixture.CheckAsync()).Select(notice => notice.Message));
        Assert.Equal("Чай", (await fixture.Store.ListAsync(Me)).First(parcel => parcel.Number == One).State.Contents);
        Assert.Empty(await fixture.CheckAsync());
    }

    [Fact]
    public async Task TwoMembersWithOneNumberAreAskedAboutSeparately()
    {
        using var fixture = await Fixture.CreateAsync();
        fixture.Tracker.Codes[One] = 5;
        await fixture.Sender.Send(new AddParcelCommand(Me, Guild, One, null, FakeTracker.Phone));
        await fixture.Sender.Send(new AddParcelCommand(Friend, Guild, One, null, null));
        fixture.Tracker.Questions.Clear();
        fixture.Tracker.Codes[One] = 7;
        Assert.Equal(2, (await fixture.CheckAsync()).Count);
        Assert.All(fixture.Tracker.Questions, question => Assert.Single(question));
        Assert.True((await fixture.Store.ListAsync(Me))[0].State.HasDetails);
        Assert.False((await fixture.Store.ListAsync(Friend))[0].State.HasDetails);
    }

    [Fact]
    public async Task ReadsBothOfNovaPoshtasAnswers()
    {
        var tracked = await Client("""
            {"success":true,"data":[{"Number":"20450000000001","StatusCode":"5","DateCreated":"22-12-2026 15:11:29","Status":"У дорозі","DocumentCost":"104.34","CitySender":"Дніпро",
            "CityRecipient":"Харків","WarehouseRecipient":"Поштомат","PayerType":"Recipient","CargoDescriptionString":"","AfterpaymentOnGoodsCost":"","ScheduledDeliveryDate":"0001-01-01 00:00:00","DocumentWeight":0.92}],"errors":[]}
            """).TrackAsync([(One, null)], default);
        var state = tracked.Parcels[One];
        Assert.Equal((ParcelPhase.Moving, 104.34m, 0.92m, true, false), (state.Phase, state.DeliveryCost, state.Weight, state.ReceiverPays, state.HasDetails));
        Assert.Null(state.GoodsCost);
        Assert.Null(state.ExpectedAt);
        Assert.Equal(new DateTimeOffset(2026, 12, 22, 13, 11, 29, TimeSpan.Zero), state.SentAt!.Value.ToUniversalTime());

        var incoming = await Client("""
            {"success":true,"data":[{"result":[{"Number":"20450000000002","TrackingStatusName":"У дорозі","TrackingStatusCode":"5","DateTime":"2026-12-22 15:11:29","DocumentCost":104.34,
            "ScheduledDeliveryDate":"2026-12-23 21:00:00","CargoDescription":"Чай","ExpressWaybillPaymentStatus":"NeedPayment","AfterpaymentOnGoodsCost":"868.56","FirstDayStorage":""}]}],"errors":[]}
            """).IncomingAsync(FakeTracker.Key, default);
        Assert.Equal(("Чай", 868.56m, false, true), (incoming.Parcels[Two].Contents, incoming.Parcels[Two].GoodsCost, incoming.Parcels[Two].Paid, incoming.Parcels[Two].HasDetails));
        Assert.NotNull(incoming.Parcels[Two].ExpectedAt);

        Assert.Equal(ParcelAnswerStatus.KeyRejected, (await Client("""{"success":false,"data":[],"errors":["API key expired"]}""").IncomingAsync(FakeTracker.Key, default)).Status);
        Assert.Equal(ParcelAnswerStatus.Failed, (await Client("""{"success":false,"data":[],"errors":["To many requests"]}""").IncomingAsync(FakeTracker.Key, default)).Status);
        Assert.Equal(ParcelAnswerStatus.Failed, (await Client("<html>").TrackAsync([(One, null)], default)).Status);
    }

    [Fact]
    public async Task ReadsTheRoad()
    {
        var answer = await Client("""
            {"number":"20450000000001","parcels":[{"length":30,"width":"20","height":12.5,"volumetric_weight":1.8}],"tracking":[
            {"code":"1","event":"Accepted","event_name":"Прийняли у відділенні 7","event_status":"passed","date":"2026-12-22 15:11:00","settlement_name":"Дніпро"},
            {"code":"5","event":"Arrival","event_name":"Прибула в депо","event_status":"now","date":"2026-12-23T13:52:00+02:00","settlement_name":"Харків"},
            {"code":"5","event":"Hidden","event_name":"","event_status":"future","date":""},
            {"code":"9","event":"ReceivedDoorsFuture","event_name":"Кур’єр доставить","event_status":"future","date":"2026-12-23T18:00:00+02:00","settlement_name":null}]}
            """).RoadAsync(One, "uk", default);
        var road = answer.Road!;
        Assert.Equal(("uk", "30×20×12.5", 1.8m), (road.Language, road.Size, road.VolumeWeight));
        Assert.Equal([ParcelStopWhen.Passed, ParcelStopWhen.Now, ParcelStopWhen.Next], road.Stops.Select(stop => stop.When));
        Assert.Equal(new DateTimeOffset(2026, 12, 22, 13, 11, 0, TimeSpan.Zero), road.Stops[0].At!.Value.ToUniversalTime());
        Assert.Equal(new DateTimeOffset(2026, 12, 23, 11, 52, 0, TimeSpan.Zero), road.Stops[1].At);
        Assert.Equal(("Харків", true, false), (road.Stops[1].Place, road.Stops[1].HasTime, road.Stops[2].HasTime));

        Assert.Equal(new ParcelRoadAnswer(ParcelAnswerStatus.Ok, null), await Client("{}", HttpStatusCode.UnprocessableEntity).RoadAsync(One, "uk", default));
        Assert.Equal(ParcelAnswerStatus.Failed, (await Client("<html>").RoadAsync(One, "uk", default)).Status);
        Assert.Equal(ParcelAnswerStatus.Failed, (await Client("{}", HttpStatusCode.TooManyRequests).RoadAsync(One, "uk", default)).Status);
    }

    [Fact]
    public async Task KeepsTheLastRoadSeen()
    {
        using var fixture = await Fixture.CreateAsync();
        fixture.Tracker.Codes[One] = 5;
        var id = (await fixture.Sender.Send(new AddParcelCommand(Me, Guild, One, null, null))).Value.Id;
        Task<HappyMix.Domain.Abstractions.Result<ParcelRoad?>> Ask(ulong who = Me, string language = "uk") => fixture.Sender.Send(new AskParcelRoadCommand(who, id, language));
        Assert.True((await Ask(Friend)).IsFailure);
        Assert.Null((await Ask()).Value);
        fixture.Tracker.Status = ParcelAnswerStatus.Failed;
        Assert.True((await Ask()).IsFailure);

        fixture.Tracker.Status = ParcelAnswerStatus.Ok;
        fixture.Tracker.Road = new ParcelRoad("uk", new DateTimeOffset(2026, 12, 23, 12, 0, 0, TimeSpan.Zero), [new ParcelStop("Прибула", "Харків", null, true, ParcelStopWhen.Now)], null, null);
        Assert.Single((await Ask()).Value!.Stops);
        int asked = fixture.Tracker.RoadQuestions.Count;
        await Ask();
        Assert.Equal(asked, fixture.Tracker.RoadQuestions.Count);

        // Another language asks again; without an answer or a road the last one stays, also after an ordinary check.
        fixture.Tracker.Road = null;
        fixture.Tracker.Codes[One] = 9;
        await fixture.CheckAsync();
        Assert.Equal("Прибула", (await Ask(language: "en")).Value!.Stops[0].Name);
        fixture.Tracker.Status = ParcelAnswerStatus.Failed;
        Assert.Equal("uk", (await Ask(language: "en")).Value!.Language);
        Assert.Equal(asked + 2, fixture.Tracker.RoadQuestions.Count);
    }

    private static NovaPoshtaClient Client(string answer, HttpStatusCode status = HttpStatusCode.OK) => new(new OneAnswer(answer, status), new MovableClock(), NullLogger<NovaPoshtaClient>.Instance);

    private sealed class OneAnswer(string body, HttpStatusCode status) : HttpMessageHandler, IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(this, false);

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
    }

    private sealed class MovableClock : IClock
    {
        public DateTimeOffset UtcNow { get; set; } = new(2026, 12, 23, 12, 0, 0, TimeSpan.Zero);
    }

    private sealed class Fixture : IDisposable
    {
        private SqliteTestDatabase database = null!;
        private ServiceProvider application = null!;
        public FakeTracker Tracker { get; } = new();
        public ISender Sender => application.GetRequiredService<ISender>();
        public IParcelStore Store => database.Services.GetRequiredService<IParcelStore>();

        public async Task<IReadOnlyList<ParcelNotice>> CheckAsync() => (await Sender.Send(new CheckParcelsCommand())).Value;

        public static async Task<Fixture> CreateAsync()
        {
            var fixture = new Fixture { database = await SqliteTestDatabase.CreateAsync() };
            fixture.application = new ServiceCollection().AddLogging().AddSingleton(fixture.Store).AddSingleton<IParcelTracker>(fixture.Tracker)
                .AddSingleton<ISecretBox, FakeSecrets>().AddSingleton<IClock, MovableClock>().AddApplication().BuildServiceProvider();
            return fixture;
        }

        public void Dispose()
        {
            application?.Dispose();
            database?.Dispose();
        }
    }
}
