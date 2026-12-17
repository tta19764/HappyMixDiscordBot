using HappyMix.Bot.Services;

namespace HappyMix.Bot.Preview;

/// <summary>Made-up server emoji drawn as coloured letters, so the picker has something to show without Discord.</summary>
internal sealed class PreviewEmotes : IServerEmotes
{
    private static readonly ServerEmote[] Emotes =
    [
        Make(1, "pog", "#e85d75"), Make(2, "kekw", "#f2b64b"), Make(3, "gg", "#3fbf8f"), Make(4, "sadge", "#5b8def"), Make(5, "monkas", "#afa2ff")
    ];

    public IReadOnlyList<ServerEmote> List(ulong guildId) => Emotes;

    private static ServerEmote Make(int id, string name, string colour)
    {
        string svg = $"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><circle cx='16' cy='16' r='15' fill='{colour}'/>"
            + $"<text x='16' y='21' font-size='14' font-family='sans-serif' font-weight='700' text-anchor='middle' fill='#fff'>{char.ToUpperInvariant(name[0])}</text></svg>";
        return new ServerEmote($"<:{name}:90000000000000{id:D4}>", name, "data:image/svg+xml," + Uri.EscapeDataString(svg));
    }
}
