using HappyMix.Application.Abstractions.Parcels;
using HappyMix.Application.Parcels;

namespace HappyMix.Application.Tests.Parcels;

/// <summary>Nova Poshta: what each number answers. The right phone brings the details, as for real.</summary>
internal sealed class FakeTracker : IParcelTracker
{
    public const string Key = "0123456789abcdef0123456789abcdef", Phone = "380501234567";

    public Dictionary<string, int> Codes { get; } = [];
    public Dictionary<string, ParcelState> Incoming { get; } = [];
    public ParcelAnswerStatus KeyStatus { get; set; } = ParcelAnswerStatus.Ok;
    public ParcelAnswerStatus Status { get; set; } = ParcelAnswerStatus.Ok;
    public ParcelRoad? Road { get; set; }
    public List<string> RoadQuestions { get; } = [];
    public List<(string Number, string? Phone)[]> Questions { get; } = [];

    public static ParcelState State(int code, bool details) => ParcelState.Unknown with
    {
        Phase = ParcelRules.Phase(code), StatusCode = code, StatusText = "status " + code, ToCity = "Харків", Contents = details ? "Чай" : null, GoodsCost = details ? 868.56m : null,
        HasDetails = details
    };

    public Task<ParcelAnswer> TrackAsync(IReadOnlyCollection<(string Number, string? Phone)> parcels, CancellationToken cancellationToken)
    {
        Questions.Add([.. parcels]);
        return Task.FromResult(Status != ParcelAnswerStatus.Ok ? ParcelAnswer.Of(Status)
            : new ParcelAnswer(Status, parcels.ToDictionary(item => item.Number, item => State(Codes.GetValueOrDefault(item.Number, 3), item.Phone == Phone))));
    }

    public Task<ParcelRoadAnswer> RoadAsync(string number, string language, CancellationToken cancellationToken)
    {
        RoadQuestions.Add(number);
        return Task.FromResult(new ParcelRoadAnswer(Status, Status == ParcelAnswerStatus.Ok && Road is not null ? Road with { Language = language } : null));
    }

    public Task<ParcelAnswer> IncomingAsync(string key, CancellationToken cancellationToken) =>
        Task.FromResult(KeyStatus != ParcelAnswerStatus.Ok || key != Key ? ParcelAnswer.Of(KeyStatus == ParcelAnswerStatus.Ok ? ParcelAnswerStatus.KeyRejected : KeyStatus)
            : new ParcelAnswer(ParcelAnswerStatus.Ok, new Dictionary<string, ParcelState>(Incoming)));
}

internal sealed class FakeSecrets : ISecretBox
{
    public string Protect(string secret) => "box:" + new string([.. secret.Reverse()]);

    public string? Reveal(string? box) => box?.StartsWith("box:", StringComparison.Ordinal) == true ? new string([.. box[4..].Reverse()]) : null;
}

internal sealed class FakeParcelNotifier : IParcelNotifier
{
    public bool Open { get; set; } = true;

    public Task TellAsync(ParcelNotice notice, CancellationToken cancellationToken) => Task.CompletedTask;

    public Task<bool> TestAsync(ulong userId, CancellationToken cancellationToken) => Task.FromResult(Open);
}
