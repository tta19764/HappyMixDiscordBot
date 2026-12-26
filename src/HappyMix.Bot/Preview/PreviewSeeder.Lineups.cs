using HappyMix.Application.Abstractions.Utility;

namespace HappyMix.Bot.Preview;

internal sealed partial class PreviewSeeder
{
    /// <summary>
    /// Lineups on the maps, and Anubis with a spot and a name of the server's own. The videos are made up, so the player shows nothing.
    /// </summary>
    private async Task SeedLineupsAsync(ulong[] people, DateTimeOffset now, CancellationToken cancellationToken)
    {
        const string map = "mirage";
        var store = services.GetRequiredService<IUtilityStore>();
        if ((await store.ListAsync(Guild, cancellationToken)).Count > 0)
            return;
        await store.SavePositionAsync(Guild, new UtilityPosition("anubis", "Our corner", "Наш куток", "Наш угол"), null, people[0], cancellationToken);
        (string Map, UtilitySide? Side, UtilityKind? Kind, string? Landing, string? From, int Person)[] made =
        [
            (map, UtilitySide.T, UtilityKind.Smoke, "Window", "Top Mid", 0), (map, UtilitySide.T, UtilityKind.Smoke, "Jungle", "A Ramp", 1), (map, UtilitySide.T, UtilityKind.Smoke, "Connector", "A Ramp", 1),
            (map, UtilitySide.T, UtilityKind.Molotov, "A Site", "Palace", 2), (map, UtilitySide.T, UtilityKind.Flash, "A Site", "A Ramp", 0), (map, UtilitySide.CT, UtilityKind.Smoke, "A Ramp", "CT Spawn", 3),
            (map, UtilitySide.CT, UtilityKind.Molotov, "B Apartments", "B Site", 2), (map, UtilitySide.CT, UtilityKind.Flash, "Mid", "Window", 1), (map, UtilitySide.T, UtilityKind.Smoke, "Market", "B Apartments", 3),
            ("inferno", UtilitySide.T, UtilityKind.Smoke, "Coffins", "Banana", 0), ("inferno", UtilitySide.T, UtilityKind.Molotov, "Dark", null, 1),
            (map, null, null, null, null, 1), ("nuke", null, null, null, null, 2)
        ];
        foreach (var (index, (place, side, kind, landing, from, person)) in made.Index())
        {
            string video = (7_000_000_000_000_000_000 + index).ToString(System.Globalization.CultureInfo.InvariantCulture);
            await store.AddAsync(new UtilityClip(Guid.NewGuid(), Guild, ClipProvider.TikTok, video, $"https://www.tiktok.com/@preview/video/{video}", place, side, kind, landing, from,
                null, null, people[person], now.AddDays(-index)), cancellationToken);
        }
    }
}
