using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace HappyMix.Application.Hearthstone;

/// <summary>
/// Our own Ukrainian of the cards: Hearthstone has none. A text is found by its English words without the numbers, so a
/// patch that only changes numbers stays translated, and a rewritten text is English until somebody translates it anew.
/// </summary>
public static partial class BattlegroundsUkrainian
{
    /// <param name="Names">Of cards and hero powers, by the English name.</param>
    /// <param name="Texts">By <see cref="KeyOf"/>. "#" is the next number of the English text, "[карту|карти|карт]" the form of a word after it.</param>
    public sealed record Vocabulary(IReadOnlyDictionary<string, string> Names, IReadOnlyDictionary<string, string> Texts);

    private static readonly Lazy<Vocabulary> All = new(() =>
    {
        using var file = typeof(BattlegroundsUkrainian).Assembly.GetManifestResourceStream("HappyMix.Hearthstone.battlegrounds.uk.json")!;
        return JsonSerializer.Deserialize<Vocabulary>(file, JsonSerializerOptions.Web)!;
    });

    public static Vocabulary Words => All.Value;

    public static BattlegroundsCard Translate(BattlegroundsCard card) => card with { Uk = Translate(card.En) };

    /// <summary>None when the text isn't translated. A new card may have a text we know: then only its name stays English.</summary>
    public static BattlegroundsWords? Translate(BattlegroundsWords english)
    {
        string? name = Words.Names.GetValueOrDefault(english.Name);
        string? text = english.Text.Length == 0 ? "" : TextOf(english.Text);
        return text is null || text.Length == 0 && name is null ? null
            : new BattlegroundsWords(name ?? english.Name, text, english.Power is { } power ? Words.Names.GetValueOrDefault(power, power) : null);
    }

    public static string KeyOf(string text) => Numbers().Replace(Plain(text), "#");

    /// <summary>The form of a word after a number: 1 карта, 2 карти, 5 карт.</summary>
    public static int FormOf(int count) => count % 100 is >= 11 and <= 14 ? 2 : (count % 10) switch { 1 => 0, 2 or 3 or 4 => 1, _ => 2 };

    private static string? TextOf(string english)
    {
        if (!Words.Texts.TryGetValue(KeyOf(english), out string? ukrainian))
            return null;
        string[] numbers = Numbers().Matches(Plain(english)).Select(number => number.Value).ToArray();
        int used = 0;
        return Slots().Replace(ukrainian, slot => slot.Value == "#" ? numbers[used++]
            : slot.Groups[1 + FormOf(int.Parse(numbers[used - 1], CultureInfo.InvariantCulture))].Value);
    }

    private static string Plain(string text) => Spaces().Replace(Tags().Replace(text, ""), " ").Trim();

    [GeneratedRegex(@"\d+")]
    private static partial Regex Numbers();

    [GeneratedRegex("<[^>]+>")]
    private static partial Regex Tags();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();

    [GeneratedRegex(@"#|\[([^|\]]+)\|([^|\]]+)\|([^|\]]+)\]")]
    private static partial Regex Slots();
}
