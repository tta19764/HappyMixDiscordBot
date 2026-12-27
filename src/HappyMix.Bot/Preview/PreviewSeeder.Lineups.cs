using HappyMix.Application.Abstractions.Utility;

namespace HappyMix.Bot.Preview;

internal sealed partial class PreviewSeeder
{
    /// <summary>
    /// Lineups on the maps, one video with three of them, and Anubis with a spot and a name of the server's own. The videos are made up, so the player shows nothing.
    /// </summary>
    private async Task SeedLineupsAsync(ulong[] people, DateTimeOffset now, CancellationToken cancellationToken)
    {
        const string map = "mirage";
        var store = services.GetRequiredService<IUtilityStore>();
        if ((await store.ListAsync(Guild, cancellationToken)).Count > 0)
            return;
        await store.SavePositionAsync(Guild, new UtilityPosition("anubis", "Our corner", "Наш куток", "Наш угол"), null, people[0], cancellationToken);
        (string Map, UtilitySide? Side, UtilityKind? Kind, string? Landing, string? From, int Person, int Video)[] made =
        [
            (map, UtilitySide.T, UtilityKind.Smoke, "Window", "Top Mid", 0, 0), (map, UtilitySide.T, UtilityKind.Smoke, "Jungle", "A Ramp", 1, 1), (map, UtilitySide.T, UtilityKind.Smoke, "Connector", "A Ramp", 1, 1),
            (map, UtilitySide.T, UtilityKind.Molotov, "A Site", "Palace", 2, 3), (map, UtilitySide.T, UtilityKind.Flash, "A Site", "A Ramp", 0, 1), (map, UtilitySide.CT, UtilityKind.Smoke, "A Ramp", "CT Spawn", 3, 5),
            (map, UtilitySide.CT, UtilityKind.Molotov, "B Apartments", "B Site", 2, 6), (map, UtilitySide.CT, UtilityKind.Flash, "Mid", "Window", 1, 7), (map, UtilitySide.T, UtilityKind.Smoke, "Market", "B Apartments", 3, 8),
            ("inferno", UtilitySide.T, UtilityKind.Smoke, "Coffins", "Banana", 0, 9), ("inferno", UtilitySide.T, UtilityKind.Molotov, "Dark", null, 1, 10),
            (map, null, null, null, null, 1, 11), ("nuke", null, null, null, null, 2, 12)
        ];
        foreach (var (place, side, kind, landing, from, person, number) in made)
        {
            string video = (7_000_000_000_000_000_000 + number).ToString(System.Globalization.CultureInfo.InvariantCulture);
            await store.AddAsync(new UtilityClip(Guid.NewGuid(), Guild, ClipProvider.TikTok, video, $"https://www.tiktok.com/@preview/video/{video}", place, side, kind, landing, from,
                null, null, people[person], now.AddDays(-number))
            {
                // One lineup of the video with three has no time yet.
                StartsAt = (number, landing) switch { (1, "Jungle") => 4, (1, "Connector") => 41, _ => null }
            }, cancellationToken);
        }
    }
}
