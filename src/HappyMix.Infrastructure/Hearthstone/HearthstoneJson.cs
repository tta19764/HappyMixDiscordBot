using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml;
using HappyMix.Application.Hearthstone;

namespace HappyMix.Infrastructure.Hearthstone;

/// <summary>
/// Reads Battlegrounds from HearthstoneJSON (api.hearthstonejson.com), which publishes the card data of every game build.
/// The game marks the minions, tavern spells and heroes that can be offered now. For Timewarped cards and trinkets it
/// marks the ones that are ready to be offered, but not whether the season has them at all: that is in <see cref="Seasons"/>.
/// </summary>
internal sealed partial class HearthstoneJson(IHttpClientFactory clients) : IBattlegroundsSource
{
    public const string HttpClientName = "HearthstoneJson";
    private const string Home = "https://api.hearthstonejson.com/v1/";
    private const string Pictures = "https://art.hearthstonejson.com/v1/";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>What a season adds, by the builds it lasted. To be changed here when a season brings or drops one.</summary>
    internal static readonly (BattlegroundsKind Kind, int From, int To)[] Seasons =
        [(BattlegroundsKind.Trinket, 248348, 256589), (BattlegroundsKind.Timewarped, 256590, int.MaxValue)];

    /// <summary>The numbers of the game's marks: a trinket in the pool, and a minor or major Timewarped card in it.</summary>
    private static readonly Dictionary<string, BattlegroundsKind> Marks = new(StringComparer.Ordinal)
    {
        ["3407"] = BattlegroundsKind.Trinket, ["4466"] = BattlegroundsKind.Timewarped, ["4467"] = BattlegroundsKind.Timewarped
    };

    private static readonly Dictionary<string, string> Types = new(StringComparer.Ordinal) { ["MECHANICAL"] = "mech", ["PET"] = "beast" };

    private static readonly Dictionary<string, string> Keywords = new(StringComparer.Ordinal)
    {
        ["BATTLECRY"] = "battlecry", ["DEATHRATTLE"] = "deathrattle", ["BACON_RALLY"] = "rally", ["END_OF_TURN_TRIGGER"] = "endOfTurn", ["START_OF_COMBAT"] = "startOfCombat",
        ["DIVINE_SHIELD"] = "divineShield", ["TAUNT"] = "taunt", ["REBORN"] = "reborn", ["WINDFURY"] = "windfury", ["VENOMOUS"] = "venomous", ["STEALTH"] = "stealth",
        ["KEYWORD_RESILIENT"] = "resilient", ["MAGNETIC"] = "magnetic", ["AVENGE"] = "avenge", ["CHOOSE_ONE"] = "chooseOne", ["DISCOVER"] = "discover",
        ["BACON_MISSION"] = "mission", ["BACON_ACTIVATE_TOOLTIP"] = "activate", ["BACON_SPELLCRAFT_ID"] = "spellcraft", ["BACON_BLOOD_GEM_TOOLTIP"] = "bloodGem",
        ["BACON_REFRESH_TOOLTIP"] = "refresh", ["BACON_PASS_TOOLTIP"] = "pass"
    };

    public async Task<IReadOnlyList<int>> BuildsAsync(CancellationToken cancellationToken) =>
        BuildsIn(await clients.CreateClient(HttpClientName).GetStringAsync(Home, cancellationToken));

    public async Task<BattlegroundsPool> ReadAsync(int build, CancellationToken cancellationToken)
    {
        string folder = Home + build.ToString(CultureInfo.InvariantCulture);
        using var client = clients.CreateClient(HttpClientName);
        var kinds = Seasons.Where(season => build >= season.From && build <= season.To).Select(season => season.Kind).ToHashSet();
        Dictionary<string, BattlegroundsKind> marked = [];
        if (kinds.Count > 0)
        {
            using var answer = await OpenAsync(client, folder + "/CardDefs.base.xml", cancellationToken);
            await using var xml = await answer.Content.ReadAsStreamAsync(cancellationToken);
            marked = await MarkedAsync(xml, kinds, cancellationToken);
        }
        var (english, at) = await CardsAsync(client, folder + "/enUS/cards.json", cancellationToken);
        var (russian, _) = await CardsAsync(client, folder + "/ruRU/cards.json", cancellationToken);
        return new BattlegroundsPool(build, at, Pool(english, russian, marked));
    }

    public async Task<byte[]?> PictureAsync(string cardId, BattlegroundsLook look, bool large, CancellationToken cancellationToken)
    {
        string size = large ? "512x" : "256x";
        string path = look == BattlegroundsLook.Art ? $"{size}/{cardId}.webp" : $"bgs/latest/{(look == BattlegroundsLook.Ru ? "ruRU" : "enUS")}/{size}/{cardId}.png";
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(TimeSpan.FromSeconds(15));
        using var client = clients.CreateClient(HttpClientName);
        using var answer = await client.GetAsync(Pictures + path, limit.Token);
        if (answer.StatusCode == System.Net.HttpStatusCode.NotFound)
            return null;
        return await answer.EnsureSuccessStatusCode().Content.ReadAsByteArrayAsync(limit.Token);
    }

    private static async Task<HttpResponseMessage> OpenAsync(HttpClient client, string url, CancellationToken cancellationToken)
    {
        var answer = await client.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        return answer.EnsureSuccessStatusCode();
    }

    /// <summary>One card at a time: the files have every card of the game and are over 10 MB.</summary>
    private static async Task<(List<RawCard> Cards, DateTimeOffset At)> CardsAsync(HttpClient client, string url, CancellationToken cancellationToken)
    {
        using var answer = await OpenAsync(client, url, cancellationToken);
        await using var body = await answer.Content.ReadAsStreamAsync(cancellationToken);
        return (await RawAsync(body, cancellationToken), answer.Content.Headers.LastModified ?? DateTimeOffset.UtcNow);
    }

    internal static async Task<List<RawCard>> RawAsync(Stream body, CancellationToken cancellationToken)
    {
        var cards = new List<RawCard>();
        await foreach (var card in JsonSerializer.DeserializeAsyncEnumerable<RawCard>(body, Json, cancellationToken))
            if (card is { Id: not null } && (card.Set == "BATTLEGROUNDS" || card.Type == "HERO_POWER"))
                cards.Add(card);
        return cards;
    }

    internal static IReadOnlyList<int> BuildsIn(string page) =>
        BuildLink().Matches(page).Select(match => int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture)).Distinct().Order().ToArray();

    /// <summary>The cards with a mark of one of these kinds.</summary>
    internal static async Task<Dictionary<string, BattlegroundsKind>> MarkedAsync(Stream xml, HashSet<BattlegroundsKind> kinds, CancellationToken cancellationToken)
    {
        var marked = new Dictionary<string, BattlegroundsKind>(StringComparer.Ordinal);
        using var reader = XmlReader.Create(xml, new XmlReaderSettings { Async = true, DtdProcessing = DtdProcessing.Prohibit, IgnoreWhitespace = true, IgnoreComments = true });
        string? card = null;
        while (await reader.ReadAsync())
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (reader.NodeType != XmlNodeType.Element)
                continue;
            if (reader.Name == "Entity")
                card = reader.GetAttribute("CardID");
            else if (reader.Name == "Tag" && card is not null && Marks.TryGetValue(reader.GetAttribute("enumID") ?? "", out var kind) && kinds.Contains(kind) && reader.GetAttribute("value") is not "0")
                marked[card] = kind;
        }
        return marked;
    }

    internal static IReadOnlyList<BattlegroundsCard> Pool(IEnumerable<RawCard> english, IEnumerable<RawCard> russian, IReadOnlyDictionary<string, BattlegroundsKind> marked)
    {
        var all = english.ToArray();
        var ru = russian.GroupBy(card => card.Id!, StringComparer.Ordinal).ToDictionary(group => group.Key, group => group.First(), StringComparer.Ordinal);
        var byNumber = all.GroupBy(card => card.DbfId).ToDictionary(group => group.Key, group => group.First());
        // A type that has left the pool leaves with its Timewarped cards and trinkets, which keep their marks.
        var types = all.Where(card => card.IsBattlegroundsPoolMinion).SelectMany(card => card.Races ?? []).CountBy(type => type).Where(type => type.Value >= 5).Select(type => type.Key).ToHashSet(StringComparer.Ordinal);
        return all.Select(card => (Card: card, Kind: KindOf(card)))
            .Where(item => item.Kind is not null)
            .Select(item => Card(item.Card, item.Kind!.Value))
            .OrderBy(card => card.Kind).ThenBy(card => card.Tier ?? 0).ThenBy(card => card.En.Name, StringComparer.Ordinal).ThenBy(card => card.Id, StringComparer.Ordinal).ToArray();

        BattlegroundsKind? KindOf(RawCard card)
        {
            if (card.IsBattlegroundsPoolMinion)
                return BattlegroundsKind.Minion;
            if (card.IsBattlegroundsPoolSpell)
                return BattlegroundsKind.Spell;
            if (card.BattlegroundsHero)
                return BattlegroundsKind.Hero;
            // The golden copy of a card isn't a card of its own.
            if (card.BattlegroundsNormalDbfId is not null || !marked.TryGetValue(card.Id!, out var kind))
                return null;
            var own = card.Races ?? card.BattlegroundsAssociatedRaces ?? [];
            return own.Length == 0 || types.Count == 0 || own.Any(type => type == "ALL" || types.Contains(type)) ? kind : null;
        }

        BattlegroundsCard Card(RawCard card, BattlegroundsKind kind)
        {
            bool hero = kind == BattlegroundsKind.Hero, minion = card.Type == "MINION";
            var power = hero && card.HeroPowerDbfId is { } number ? byNumber.GetValueOrDefault(number) : null;
            var keywords = Known(card.Mechanics);
            return new BattlegroundsCard(card.Id!, kind, kind == BattlegroundsKind.Trinket || hero ? null : card.TechLevel, minion ? card.Attack ?? 0 : null, minion ? card.Health ?? 0 : hero ? card.Health : null,
                hero ? card.Armor ?? 0 : null, kind == BattlegroundsKind.Minion || hero ? null : card.Cost,
                (card.Races ?? card.BattlegroundsAssociatedRaces ?? []).Select(type => Types.GetValueOrDefault(type) ?? type.ToLowerInvariant()).ToArray(),
                keywords, Known(card.ReferencedTags).Except(keywords, StringComparer.Ordinal).ToArray(), card.IsBattlegroundsDuosExclusive,
                kind == BattlegroundsKind.Trinket ? card.SpellSchool == "GREATER_TRINKET" : null,
                Words(card, power), Words(ru.GetValueOrDefault(card.Id!) ?? card, power is null ? null : ru.GetValueOrDefault(power.Id!) ?? power));
        }
    }

    private static string[] Known(string[]? tags) => (tags ?? []).Select(tag => Keywords.GetValueOrDefault(tag)).OfType<string>().Distinct(StringComparer.Ordinal).ToArray();

    private static BattlegroundsWords Words(RawCard card, RawCard? power) => new(Tidy(card.Name), Tidy(power is null ? card.Text : power.Text), power is null ? null : Tidy(power.Name));

    /// <summary>
    /// Card texts have line breaks where the card is too narrow, and "[x]" in front when they were set by hand. Some have
    /// what they say later in a game glued on, marks inside marks, the forms of a word, like "3 |4(turn, turns)", or the
    /// number of a type (92, Naga) where the game writes the type of this lobby.
    /// </summary>
    internal static string Tidy(string? text)
    {
        string tidy = Spaces().Replace((text ?? "").Replace("[x]", "", StringComparison.Ordinal).Replace("[d]", "", StringComparison.Ordinal).Replace("-\n", "-", StringComparison.Ordinal), " ").Trim();
        if (tidy.Length > 40)
            foreach (var number in Glue().Matches(tidy).Where(number => tidy.AsSpan(number.Index + number.Length).StartsWith(tidy.AsSpan(0, 12), StringComparison.Ordinal)).Take(1))
                tidy = tidy[..number.Index].Trim();
        tidy = Forms().Replace(tidy, match =>
        {
            int count = int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture);
            string[] forms = match.Groups[4].Value.Split(',', StringSplitOptions.TrimEntries);
            int form = forms.Length < 3 ? (count == 1 ? 0 : 1) : BattlegroundsUkrainian.FormOf(count);
            return match.Groups[1].Value + match.Groups[2].Value + " " + match.Groups[3].Value + forms[Math.Min(form, forms.Length - 1)];
        });
        tidy = AnyType().Replace(tidy, match => match.Value.StartsWith("типа", StringComparison.Ordinal) ? "одного типа"
            : match.Groups[1].Value + (match.Groups[2].Success ? " minions of one type" : " minion of one type"));
        int depth = 0;
        return Bold().Replace(tidy, mark => mark.Value == "<b>" ? (depth++ == 0 ? mark.Value : "") : depth > 0 && --depth == 0 ? mark.Value : "");
    }

    [GeneratedRegex(@"(?<=[.!)>])\d+(?=\S)")]
    private static partial Regex Glue();

    [GeneratedRegex(@"(\d+)(\)?)\s*((?:</?b>)*)\s*\|4\s*\(([^)]*)\)")]
    private static partial Regex Forms();

    [GeneratedRegex(@"типа «92»|((?<=\b(\d+) )(?:random|extra)|random|next) 92\b")]
    private static partial Regex AnyType();

    [GeneratedRegex("</?b>")]
    private static partial Regex Bold();

    [GeneratedRegex("href=\"(?:/v1/)?(\\d{3,})/?\"")]
    private static partial Regex BuildLink();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();

    internal sealed record RawCard(string? Id, int DbfId, string? Name, string? Text, string? Type, string? Set, int? TechLevel, int? Attack, int? Health, int? Armor, int? Cost, string[]? Races,
        string[]? Mechanics, string[]? ReferencedTags, string? SpellSchool, bool IsBattlegroundsPoolMinion, bool IsBattlegroundsPoolSpell, bool BattlegroundsHero, bool IsBattlegroundsDuosExclusive,
        int? HeroPowerDbfId, int? BattlegroundsNormalDbfId, string[]? BattlegroundsAssociatedRaces);
}
