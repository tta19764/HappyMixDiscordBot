using System.Net;
using System.Text;
using System.Text.Json.Nodes;

namespace HappyMix.Bot.Preview;

/// <summary>The Steam Workshop for the preview: made-up Barotrauma mods and one collection. Every other request passes through.</summary>
internal sealed class PreviewWorkshop : DelegatingHandler
{
    private static readonly DateTimeOffset Start = DateTimeOffset.UtcNow;

    /// <summary>A collection of most of them.</summary>
    public const string Collection = "9000000100";

    public static readonly (string Id, string Title, string About, int Kilobytes, double Days, string Tag)[] Mods =
    [
        ("9000000001", "Deep Sonar Overhaul", "Clearer sonar, more kinds of echoes and a map of what you have already seen.", 4_310, 2, "Item"),
        ("9000000002", "Quieter Pumps", "New sounds for pumps, doors and engines. Changes no numbers.", 18_400, 40, "Art"),
        ("9000000003", "Kestrel Mk II", "A fast scout submarine for a crew of three to five.", 2_950, 12, "Submarine"),
        ("9000000004", "Better Medical Bay", "Labels on every cabinet and a table that shows what a patient has.", 900, 95, "Item"),
        ("9000000005", "Abyss Horrors", "Eight new creatures for the end of a campaign. Bring a bigger gun.", 61_200, 6, "Creature"),
        ("9000000006", "Europa Radio", "Twenty calm songs for the jukebox.", 142_000, 210, "Art"),
        ("9000000007", "Roomy Backpacks", "Four more places in every backpack.", 120, 18, "Item"),
        ("9000000008", "Outpost Traders", "Merchants with their own stories and stocks.", 7_700, 71, "Event"),
        ("9000000009", "Old Whale", "A slow, tough and very cheap transport.", 3_300, 330, "Submarine")
    ];

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (request.RequestUri is not { Host: "api.steampowered.com" } uri || !uri.AbsolutePath.StartsWith("/ISteamRemoteStorage/", StringComparison.Ordinal))
            return await base.SendAsync(request, cancellationToken);
        var form = System.Web.HttpUtility.ParseQueryString(request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken));
        string[] ids = form.AllKeys.Where(key => key?.StartsWith("publishedfileids", StringComparison.Ordinal) == true).Select(key => form[key]!).ToArray();
        bool collections = uri.AbsolutePath.Contains("GetCollectionDetails", StringComparison.Ordinal);
        var items = new JsonArray(ids.Select(id => (JsonNode)(collections ? Inside(id) : Item(id))).ToArray());
        var body = new JsonObject { ["response"] = new JsonObject { ["result"] = 1, [collections ? "collectiondetails" : "publishedfiledetails"] = items } };
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json"), RequestMessage = request };
    }

    private static JsonObject Inside(string id) => id != Collection ? new JsonObject { ["publishedfileid"] = id, ["result"] = 9 } : new JsonObject
    {
        ["publishedfileid"] = id, ["result"] = 1,
        ["children"] = new JsonArray(Mods.Where((_, index) => index is < 5 or 6).Select((mod, index) => (JsonNode)new JsonObject { ["publishedfileid"] = mod.Id, ["sortorder"] = index, ["filetype"] = 0 }).ToArray())
    };

    private static JsonObject Item(string id) => Mods.FirstOrDefault(mod => mod.Id == id) is not { Id: not null } mod ? new JsonObject { ["publishedfileid"] = id, ["result"] = 9 } : new JsonObject
    {
        ["publishedfileid"] = id, ["result"] = 1, ["creator"] = "76561198000000042", ["consumer_app_id"] = 602960, ["file_size"] = $"{mod.Kilobytes * 1024L}", ["title"] = mod.Title, ["description"] = mod.About,
        // The game's own picture in the store: made-up mods have none.
        ["preview_url"] = "https://cdn.akamai.steamstatic.com/steam/apps/602960/header.jpg", ["time_updated"] = Start.AddDays(-mod.Days).ToUnixTimeSeconds(), ["tags"] = new JsonArray(new JsonObject { ["tag"] = mod.Tag })
    };
}
