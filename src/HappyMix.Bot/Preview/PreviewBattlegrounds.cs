using System.Text.Json;
using HappyMix.Application.Hearthstone;
using HappyMix.Application.Stats;

namespace HappyMix.Bot.Preview;

/// <summary>HearthstoneJSON for the preview: a few dozen cards, and two older builds made up from them so that there are patches.</summary>
internal sealed class PreviewBattlegrounds : IBattlegroundsSource
{
    private const int Newest = 300_003;
    private static readonly Lazy<BattlegroundsCard[]> Cards = new(() =>
    {
        using var file = typeof(PreviewBattlegrounds).Assembly.GetManifestResourceStream("HappyMix.Bot.Preview.battlegrounds.json")!;
        return JsonSerializer.Deserialize<BattlegroundsCard[]>(file, GameStats.Json)!;
    });

    public Task<IReadOnlyList<int>> BuildsAsync(CancellationToken cancellationToken) => Task.FromResult<IReadOnlyList<int>>([Newest - 2, Newest - 1, Newest]);

    public Task<BattlegroundsPool> ReadAsync(int build, CancellationToken cancellationToken)
    {
        var cards = Cards.Value.AsEnumerable();
        // The newest patch brought Zoatroid, made three cards different and took away Old Tusker.
        if (build < Newest)
            cards = cards.Where(card => card.En.Name != "Zoatroid").Select(card => card.En.Name switch
            {
                "Sewer Rat" => card with { Attack = 2, Health = 2, En = Said(card.En, "2/3 Turtle", "1/2 Turtle"), Ru = Said(card.Ru, "черепаху 2/3", "черепаху 1/2") },
                "Annoy-o-Module" => card with { Tier = 3 },
                "Shiny Ring" => card with { Cost = 3, En = Said(card.En, "+1/+1", "+1 Attack"), Ru = Said(card.Ru, "+1/+1", "+1 к атаке") },
                _ => card
            }).Append(Cards.Value[0] with
            {
                Id = "BG20_102", Tier = 1, Attack = 1, Health = 3, Types = ["quilboar"], Keywords = ["taunt"], Mentions = [], En = new BattlegroundsWords("Old Tusker", "<b>Taunt</b>"),
                Ru = new BattlegroundsWords("Старый секач", "<b>Провокация</b>")
            });
        // The one before it, two heroes.
        if (build < Newest - 1)
            cards = cards.Where(card => card.Kind != BattlegroundsKind.Hero || card.Duos);
        return Task.FromResult(new BattlegroundsPool(build, DateTimeOffset.UtcNow.Date.AddDays((build - Newest) * 14 - 5).AddHours(18), cards.ToArray()));
    }

    /// <summary>The same made-up card for all: the preview doesn't ask the real source.</summary>
    public async Task<byte[]?> PictureAsync(string cardId, BattlegroundsLook look, bool large, CancellationToken cancellationToken)
    {
        await using var file = typeof(PreviewBattlegrounds).Assembly.GetManifestResourceStream($"HappyMix.Bot.Preview.battlegrounds-{(look == BattlegroundsLook.Art ? "art" : "card")}.png")!;
        using var copy = new MemoryStream();
        await file.CopyToAsync(copy, cancellationToken);
        return copy.ToArray();
    }

    private static BattlegroundsWords Said(BattlegroundsWords words, string now, string before) => words with { Text = words.Text.Replace(now, before, StringComparison.Ordinal) };
}
