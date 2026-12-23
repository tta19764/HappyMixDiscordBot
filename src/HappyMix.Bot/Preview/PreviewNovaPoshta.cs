using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;

namespace HappyMix.Bot.Preview;

/// <summary>
/// Nova Poshta for the preview. The last digit of a number decides where the parcel is, and any phone brings the
/// details. Any key works except one that starts with 0; it finds two parcels. Every other request passes through.
/// </summary>
internal sealed class PreviewNovaPoshta : DelegatingHandler
{
    private const string Branch = "Відділення №12 (до 30 кг): вул. Сумська, 45", Locker = "Поштомат \"Нова Пошта\" №4521: просп. Науки, 14";

    /// <summary>By last digit.</summary>
    private static readonly (int Code, string Status)[] Statuses =
    [
        (3, "Номер не знайдено"), (1, "Відправник самостійно створив цю накладну, але ще не надав до відправки"), (5, "Відправлення прямує до м. Харків."),
        (101, "На шляху до одержувача"), (7, "Прибув на відділення"), (8, "Прибув на відділення (завантажено в Поштомат)"), (9, "Відправлення отримано"),
        (103, "Відмова одержувача від отримання"), (6, "Відправлення у місті Харків, орієнтовна доставка до відділення сьогодні"), (4, "Відправлення у місті Дніпро")
    ];

    private static readonly string[] Contents = ["Чай", "Клавіатура", "Книги", "Кросівки", "Навушники", "Настільна гра"];

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (request.RequestUri is { Host: "api.novapost.com" } road)
            return Road(road.Segments[^1], request.Headers.AcceptLanguage.ToString());
        if (request.RequestUri is not { Host: "api.novaposhta.ua" })
            return await base.SendAsync(request, cancellationToken);
        var question = JsonNode.Parse(await request.Content!.ReadAsStringAsync(cancellationToken))!;
        if ((string?)question["calledMethod"] == "getStatusDocuments")
            return Answer(new JsonArray(question["methodProperties"]!["Documents"]!.AsArray()
                .Select(item => (JsonNode)Tracked((string)item!["DocumentNumber"]!, (string?)item["Phone"] is { Length: > 0 })).ToArray()));
        return ((string?)question["apiKey"])!.StartsWith('0')
            ? Json(new JsonObject { ["success"] = false, ["data"] = new JsonArray(), ["errors"] = new JsonArray("API key expired") })
            : Answer(new JsonArray(new JsonObject { ["result"] = new JsonArray(Incoming("20450900000014"), Incoming("20450900000022")) }));
    }

    /// <summary>One that is received has no road any more, and neither has an unknown one.</summary>
    private static HttpResponseMessage Road(string number, string language)
    {
        int code = Statuses[number[^1] is >= '0' and <= '9' ? number[^1] - '0' : 2].Code;
        if (code is 3 or 9)
            return new HttpResponseMessage(code == 3 ? HttpStatusCode.NotFound : HttpStatusCode.UnprocessableEntity) { Content = new StringContent("{}") };
        var (dnipro, kharkiv) = language switch { "uk" => ("Дніпро", "Харків"), "ru" => ("Днепр", "Харьков"), _ => ("Dnipro", "Kharkiv") };
        (string En, string Uk, string Ru, string Place, double Hours)[] steps =
        [
            ("The sender created the parcel but hasn’t sent it yet", "Відправник оформив посилку, але ще не відправив", "Отправитель оформил посылку, но ещё не отправил", dnipro, -27),
            ("Accepted at branch 7", "Прийняли у відділенні 7", "Приняли в отделении 7", dnipro, -26),
            ("Left the branch", "Виїхала з відділення", "Выехала из отделения", dnipro, -25),
            ("Arrived at the depot", "Прибула в депо", "Прибыла в депо", dnipro, -24.4),
            ("Left the sorting centre", "Виїхала з сортувального центру", "Выехала из сортировочного центра", dnipro, -10),
            ("Arrived at the depot", "Прибула в депо", "Прибыла в депо", kharkiv, -4),
            ("Will leave the depot", "Виїде з адресного депо", "Выедет из адресного депо", kharkiv, 1),
            ("Will arrive at the parcel locker", "Прибуде до поштомату", "Прибудет в почтомат", kharkiv, 4)
        ];
        int now = code switch { 1 => 0, 7 or 8 => 7, _ => 5 };
        return Json(new JsonObject
        {
            ["number"] = number, ["parcels"] = new JsonArray(new JsonObject { ["length"] = 30, ["width"] = 20, ["height"] = 12, ["volumetric_weight"] = 1.8 }),
            ["tracking"] = new JsonArray(steps.Select((step, index) => (JsonNode)new JsonObject
            {
                ["event_name"] = language switch { "uk" => step.Uk, "ru" => step.Ru, _ => step.En }, ["settlement_name"] = step.Place,
                ["event_status"] = index < now ? "passed" : index == now ? "now" : "future",
                ["date"] = DateTimeOffset.UtcNow.AddHours(step.Hours + (now == 7 ? -5 : 0)).ToString("O", CultureInfo.InvariantCulture)
            }).ToArray())
        });
    }

    private static JsonObject Tracked(string number, bool details)
    {
        var (code, status) = Statuses[number[^1] is >= '0' and <= '9' ? number[^1] - '0' : 2];
        if (code == 3)
            return new JsonObject { ["Number"] = number, ["StatusCode"] = "3", ["Status"] = status };
        return new JsonObject
        {
            ["Number"] = number, ["StatusCode"] = code.ToString(CultureInfo.InvariantCulture), ["Status"] = status, ["DateCreated"] = Time(-2, "dd-MM-yyyy HH:mm:ss"),
            ["CitySender"] = "Дніпро", ["CityRecipient"] = "Харків", ["WarehouseRecipient"] = code == 8 ? Locker : Branch, ["DocumentCost"] = "104.34", ["DocumentWeight"] = 0.92,
            ["PayerType"] = "Recipient", ["ScheduledDeliveryDate"] = Time(1, "dd-MM-yyyy HH:mm:ss"), ["RecipientDateTime"] = code == 9 ? Time(-1, "dd.MM.yyyy HH:mm:ss") : "",
            ["DateFirstDayStorage"] = code is 7 or 8 ? Time(5, "yyyy-MM-dd") : "", ["CargoDescriptionString"] = details ? What(number) : "",
            ["AfterpaymentOnGoodsCost"] = details ? "868.56" : "", ["ExpressWaybillPaymentStatus"] = details ? "NeedPayment" : ""
        };
    }

    private static JsonObject Incoming(string number)
    {
        var (code, status) = Statuses[number[^1] - '0'];
        return new JsonObject
        {
            ["Number"] = number, ["TrackingStatusCode"] = code.ToString(CultureInfo.InvariantCulture), ["TrackingStatusName"] = status, ["DateTime"] = Time(-2, "yyyy-MM-dd HH:mm:ss"),
            ["CitySenderDescription"] = "Київ", ["CityRecipientDescription"] = "Харків", ["RecipientAddressDescription"] = Branch, ["CargoDescription"] = What(number),
            ["DocumentCost"] = 85, ["DocumentWeight"] = 1.4, ["PayerType"] = "Recipient", ["AfterpaymentOnGoodsCost"] = "1240.00", ["ExpressWaybillPaymentStatus"] = "NeedPayment",
            ["ScheduledDeliveryDate"] = Time(1, "yyyy-MM-dd HH:mm:ss"), ["ReceivingDateTime"] = "0001-01-01 00:00:00", ["FirstDayStorage"] = ""
        };
    }

    private static string What(string number) => Contents[number.Sum(letter => letter) % Contents.Length];

    private static string Time(int days, string format) => DateTime.UtcNow.Date.AddDays(days).AddHours(15).ToString(format, CultureInfo.InvariantCulture);

    private static HttpResponseMessage Answer(JsonArray data) => Json(new JsonObject { ["success"] = true, ["data"] = data, ["errors"] = new JsonArray() });

    private static HttpResponseMessage Json(JsonNode body) => new(HttpStatusCode.OK) { Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json") };
}
