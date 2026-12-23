using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Parcels;
using HappyMix.Application.Parcels;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Parcels;

/// <summary>
/// Nova Poshta's JSON API. Tracking (<c>TrackingDocument/getStatusDocuments</c>) is public. The list of a key owner's
/// incoming parcels (<c>InternetDocument/getIncomingDocumentsByPhone</c>) isn't in their documentation, so it may stop
/// working; pasted numbers don't depend on it. Values come as text or numbers, and empty ones as "", 0 or year 1.
/// </summary>
internal sealed partial class NovaPoshtaClient(IHttpClientFactory clients, IClock clock, ILogger<NovaPoshtaClient> logger) : IParcelTracker
{
    public const string HttpClientName = "nova-poshta";
    private const int Days = 30, Most = 100;
    private static readonly Uri Address = new("https://api.novaposhta.ua/v2.0/json/");
    private static readonly TimeZoneInfo Kyiv = TimeZoneInfo.TryFindSystemTimeZoneById("Europe/Kyiv", out var zone) ? zone : TimeZoneInfo.FindSystemTimeZoneById("Europe/Kiev");
    private static readonly string[] Formats =
        ["yyyy-MM-dd HH:mm:ss", "dd-MM-yyyy HH:mm:ss", "dd.MM.yyyy HH:mm:ss", "HH:mm dd.MM.yyyy", "yyyy-MM-dd", "dd-MM-yyyy", "dd.MM.yyyy"];

    public async Task<ParcelAnswer> TrackAsync(IReadOnlyCollection<(string Number, string? Phone)> parcels, CancellationToken cancellationToken)
    {
        if (parcels.Count == 0)
            return ParcelAnswer.Of(ParcelAnswerStatus.Ok);
        var documents = new JsonArray(parcels.Select(parcel => (JsonNode)new JsonObject { ["DocumentNumber"] = parcel.Number, ["Phone"] = parcel.Phone ?? "" }).ToArray());
        var (status, data) = await AskAsync("", "TrackingDocument", "getStatusDocuments", new JsonObject { ["Documents"] = documents }, cancellationToken);
        return new ParcelAnswer(status, States(data, item => Tracked(item)));
    }

    public async Task<ParcelAnswer> IncomingAsync(string key, CancellationToken cancellationToken)
    {
        var today = TimeZoneInfo.ConvertTime(clock.UtcNow, Kyiv);
        string Day(DateTimeOffset day) => day.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture);
        var (status, data) = await AskAsync(key, "InternetDocument", "getIncomingDocumentsByPhone", new JsonObject
        {
            ["DateFrom"] = Day(today.AddDays(-Days)) + " 00:00:00", ["DateTo"] = Day(today) + " 23:59:59", ["Limit"] = Most.ToString(CultureInfo.InvariantCulture)
        }, cancellationToken);
        // The list is one level deeper than in other answers.
        var items = data.SelectMany(group => group["result"] is JsonArray result ? result.OfType<JsonObject>() : []).ToArray();
        return new ParcelAnswer(status, States(items, item => Incoming(item)));
    }

    private async Task<(ParcelAnswerStatus Status, JsonObject[] Data)> AskAsync(string key, string model, string method, JsonObject properties, CancellationToken cancellationToken)
    {
        try
        {
            using var client = clients.CreateClient(HttpClientName);
            using var response = await client.PostAsJsonAsync(Address, new JsonObject
            {
                ["apiKey"] = key, ["modelName"] = model, ["calledMethod"] = method, ["methodProperties"] = properties
            }, cancellationToken);
            response.EnsureSuccessStatusCode();
            var answer = JsonNode.Parse(await response.Content.ReadAsStringAsync(cancellationToken)) as JsonObject;
            if (answer?["success"] is JsonValue success && success.TryGetValue(out bool worked) && worked)
                return (ParcelAnswerStatus.Ok, answer["data"] is JsonArray data ? data.OfType<JsonObject>().ToArray() : []);
            string[] errors = answer?["errors"] is JsonArray list ? list.Select(error => error?.ToString() ?? "").ToArray() : [];
            bool rejected = key.Length > 0 && errors.Any(error => error.Contains("API key", StringComparison.OrdinalIgnoreCase) || error.Contains("apiKey", StringComparison.OrdinalIgnoreCase));
            if (!rejected)
                LogRefused(logger, method, string.Join("; ", errors));
            return (rejected ? ParcelAnswerStatus.KeyRejected : ParcelAnswerStatus.Failed, []);
        }
        catch (Exception error) when (error is HttpRequestException or JsonException || (error is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            LogRefused(logger, method, error.Message);
            return (ParcelAnswerStatus.Failed, []);
        }
    }

    private static Dictionary<string, ParcelState> States(IEnumerable<JsonObject> items, Func<JsonObject, ParcelState> read)
    {
        var states = new Dictionary<string, ParcelState>(StringComparer.Ordinal);
        foreach (var item in items)
            if (Text(item, "Number") is { } number)
                states[number.ToUpperInvariant()] = read(item);
        return states;
    }

    private static ParcelState Tracked(JsonObject item)
    {
        int code = Code(item, "StatusCode");
        // Without the right phone these come empty.
        bool details = Text(item, "CargoDescriptionString") is not null || Text(item, "PhoneRecipient") is not null || Text(item, "RecipientFullName") is not null;
        return new ParcelState(ParcelRules.Phase(code), code, Text(item, "Status"), Text(item, "CitySender"), Text(item, "CityRecipient"),
            Text(item, "WarehouseRecipient") ?? Text(item, "RecipientAddress"), Text(item, "CargoDescriptionString"), Money(item, "DocumentCost"), Money(item, "AfterpaymentOnGoodsCost"),
            ReceiverPays(item), Paid(item), Money(item, "DocumentWeight"), At(item, "DateCreated"), At(item, "ScheduledDeliveryDate"),
            At(item, "RecipientDateTime") ?? At(item, "ActualDeliveryDate"), Day(item, "DateFirstDayStorage"), details);
    }

    private static ParcelState Incoming(JsonObject item)
    {
        int code = Code(item, "TrackingStatusCode");
        return new ParcelState(ParcelRules.Phase(code), code, Text(item, "TrackingStatusName"), Text(item, "CitySenderDescription"), Text(item, "CityRecipientDescription"),
            Text(item, "RecipientAddressDescription"), Text(item, "CargoDescription"), Money(item, "DocumentCost"), Money(item, "AfterpaymentOnGoodsCost"), ReceiverPays(item), Paid(item),
            Money(item, "DocumentWeight"), At(item, "DateTime"), At(item, "ScheduledDeliveryDate"), At(item, "ReceivingDateTime"), Day(item, "FirstDayStorage"), true);
    }

    private static string? Text(JsonObject item, string name) => item[name] is JsonValue value && value.ToString().Trim() is { Length: > 0 } text ? text : null;

    private static int Code(JsonObject item, string name) => int.TryParse(Text(item, name), NumberStyles.None, CultureInfo.InvariantCulture, out int code) ? code : 0;

    /// <summary>Zero means Nova Poshta has no amount.</summary>
    private static decimal? Money(JsonObject item, string name) =>
        decimal.TryParse(Text(item, name), NumberStyles.Number, CultureInfo.InvariantCulture, out decimal amount) && amount > 0 ? amount : null;

    private static bool? ReceiverPays(JsonObject item) => Text(item, "PayerType") is { } payer ? payer == "Recipient" : null;

    private static bool? Paid(JsonObject item) => Text(item, "ExpressWaybillPaymentStatus") switch { "Payed" or "Paid" => true, "NeedPayment" => false, _ => null };

    /// <summary>A time in Kyiv.</summary>
    private static DateTimeOffset? At(JsonObject item, string name)
    {
        if (!DateTime.TryParseExact(Text(item, name), Formats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var local) || local.Year < 2000)
            return null;
        return new DateTimeOffset(local, Kyiv.GetUtcOffset(local));
    }

    private static DateOnly? Day(JsonObject item, string name) => At(item, name) is { } at ? DateOnly.FromDateTime(at.DateTime) : null;

    [LoggerMessage(Level = LogLevel.Warning, Message = "Nova Poshta didn't answer {Method}: {Reason}")]
    private static partial void LogRefused(ILogger logger, string method, string reason);
}
