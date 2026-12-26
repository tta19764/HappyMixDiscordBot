using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.RegularExpressions;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Hearthstone;
using HappyMix.Application.Tests.Api;
using HappyMix.Infrastructure.Hearthstone;
using HappyMix.Infrastructure.Persistence;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Players;

public sealed class BattlegroundsTests
{
    private const string English = """
        [
          { "id": "BG_1", "dbfId": 1, "name": "Rat", "text": "[x]<b>Deathrattle:</b> Summon a\n2/3 left-\nmost  Turtle.", "type": "MINION", "set": "BATTLEGROUNDS", "techLevel": 2, "attack": 3, "cost": 0,
            "isBattlegroundsPoolMinion": true, "races": ["BEAST", "MECHANICAL"], "mechanics": ["DEATHRATTLE", "TRIGGER_VISUAL"], "referencedTags": ["DEATHRATTLE", "TAUNT"], "isBattlegroundsDuosExclusive": true },
          { "id": "BG_2", "dbfId": 2, "name": "Retired", "type": "MINION", "set": "BATTLEGROUNDS", "techLevel": 2, "attack": 1, "health": 1 },
          { "id": "BG_3", "dbfId": 3, "name": "Ring", "text": "Give +1/+1.", "type": "BATTLEGROUND_SPELL", "set": "BATTLEGROUNDS", "techLevel": 3, "cost": 2, "isBattlegroundsPoolSpell": true, "battlegroundsAssociatedRaces": ["NAGA"] },
          { "id": "BG_H", "dbfId": 4, "name": "Hero", "type": "HERO", "set": "BATTLEGROUNDS", "health": 30, "armor": 12, "battlegroundsHero": true, "heroPowerDbfId": 5 },
          { "id": "BG_P", "dbfId": 5, "name": "Power", "text": "Do <i>it</i>.", "type": "HERO_POWER", "set": "TB" },
          { "id": "BG_T", "dbfId": 6, "name": "Timewarped", "type": "MINION", "set": "BATTLEGROUNDS", "techLevel": 5, "cost": 2, "attack": 7, "health": 7 },
          { "id": "BG_T_G", "dbfId": 7, "name": "Timewarped", "type": "MINION", "set": "BATTLEGROUNDS", "techLevel": 5, "battlegroundsNormalDbfId": 6 },
          { "id": "BG_M", "dbfId": 8, "name": "Mirror", "type": "BATTLEGROUND_TRINKET", "set": "BATTLEGROUNDS", "cost": 3, "spellSchool": "GREATER_TRINKET" },
          { "id": "EX1_116", "dbfId": 9, "name": "Leeroy", "type": "MINION", "set": "EXPERT1" }
        ]
        """;

    private const string Russian = """
        [
          { "id": "BG_1", "dbfId": 1, "name": "Крыса", "text": "<b>Хрип.</b>", "type": "MINION", "set": "BATTLEGROUNDS" },
          { "id": "BG_H", "dbfId": 4, "name": "Герой", "type": "HERO", "set": "BATTLEGROUNDS" },
          { "id": "BG_P", "dbfId": 5, "name": "Сила", "text": "Вот так.", "type": "HERO_POWER", "set": "TB" }
        ]
        """;

    private const string Marks = """
        <?xml version="1.0"?>
        <CardDefs build="1">
          <Entity CardID="BG_T" ID="6"><Tag enumID="4467" name="1" type="Int" value="1"/></Entity>
          <Entity CardID="BG_T_G" ID="7"><Tag enumID="4467" name="1" type="Int" value="1"/></Entity>
          <Entity CardID="BG_2" ID="2"><Tag enumID="4466" name="1" type="Int" value="0"/></Entity>
          <Entity CardID="BG_M" ID="8"><Tag enumID="3407" name="BACON_TRINKET" type="Int" value="1"/></Entity>
        </CardDefs>
        """;

    private static MemoryStream Stream(string text) => new(Encoding.UTF8.GetBytes(text));

    [Fact]
    public async Task OnlyCardsThatCanBeOfferedAreRead()
    {
        var english = await HearthstoneJson.RawAsync(Stream(English), default);
        var russian = await HearthstoneJson.RawAsync(Stream(Russian), default);
        var marked = await HearthstoneJson.MarkedAsync(Stream(Marks), [BattlegroundsKind.Timewarped], default);
        var cards = HearthstoneJson.Pool(english, russian, marked);
        Assert.Equal(["Rat", "Ring", "Hero", "Timewarped"], cards.Select(card => card.En.Name));

        var rat = cards[0];
        Assert.Equal((BattlegroundsKind.Minion, 2, 3, 0, null, true), (rat.Kind, rat.Tier, rat.Attack, rat.Health, rat.Cost, rat.Duos));
        Assert.Equal(["beast", "mech"], rat.Types);
        Assert.Equal(["deathrattle"], rat.Keywords);
        Assert.Equal(["taunt"], rat.Mentions);
        Assert.Equal("<b>Deathrattle:</b> Summon a 2/3 left-most Turtle.", rat.En.Text);
        Assert.Equal("Крыса", rat.Ru.Name);

        Assert.Equal((null, 2), (cards[1].Attack, cards[1].Cost));
        // Without Russian words the English ones stay.
        Assert.Equal("Ring", cards[1].Ru.Name);
        Assert.Equal((30, 12, "Power", "Do <i>it</i>."), (cards[2].Health, cards[2].Armor, cards[2].En.Power, cards[2].En.Text));
        Assert.Equal(("Сила", "Вот так."), (cards[2].Ru.Power, cards[2].Ru.Text));
        Assert.Equal((5, 2), (cards[3].Tier, cards[3].Cost));

        var trinkets = await HearthstoneJson.MarkedAsync(Stream(Marks), [BattlegroundsKind.Trinket], default);
        var mirror = HearthstoneJson.Pool(english, russian, trinkets).Single(card => card.Kind == BattlegroundsKind.Trinket);
        Assert.Equal(("Mirror", true, null), (mirror.En.Name, mirror.Greater, mirror.Tier));
    }

    [Fact]
    public void ACardOfATypeThatLeftIsNotOffered()
    {
        static HearthstoneJson.RawCard Raw(int number, string race, bool pool) => new($"BG_{number}", number, "Card", null, "MINION", "BATTLEGROUNDS", 3, 1, 1, null, null, [race], null, null, null, pool, false, false, false, null, null, null);
        var cards = Enumerable.Range(1, 5).Select(number => Raw(number, "BEAST", true)).Append(Raw(6, "BEAST", false)).Append(Raw(7, "NAGA", false)).ToArray();
        var marked = new Dictionary<string, BattlegroundsKind> { ["BG_6"] = BattlegroundsKind.Timewarped, ["BG_7"] = BattlegroundsKind.Timewarped };
        Assert.Equal("BG_6", HearthstoneJson.Pool(cards, [], marked).Single(card => card.Kind == BattlegroundsKind.Timewarped).Id);
    }

    [Fact]
    public void BuildsAreFoundInTheFolderList() =>
        Assert.Equal([3140, 260263, 260747], HearthstoneJson.BuildsIn("""<a href="/v1/260747/">260747</a> <a href="/v1/260747/enUS/">enUS</a> <a href="/v1/3140/">3140</a> <a href="/v1/260263/">260263</a> <a href="/v1/latest/">latest</a>"""));

    [Theory]
    [InlineData("<b><b>Blood Gem</b>s</b> now.", "<b>Blood Gems</b> now.")]
    [InlineData("On Turn 4, <b>Discover</b> two Hero Powers. <i>(3 turns left!)</i>3On Turn 4, <b>Discover</b> two Hero Powers. <i>(Done!)</i>", "On Turn 4, <b>Discover</b> two Hero Powers. <i>(3 turns left!)</i>")]
    [InlineData("Get 2 random 92. Make the next 92 Golden.", "Get 2 random minions of one type. Make the next minion of one type Golden.")]
    [InlineData("2 случайные карты типа «92».", "2 случайные карты одного типа.")]
    [InlineData("Lock it for 2 |4 (turn, turns).", "Lock it for 2 turns.")]
    [InlineData("Еще 3 |4(ход,хода,ходов)!", "Еще 3 хода!")]
    [InlineData("Еще 11 |4(ход,хода,ходов)!", "Еще 11 ходов!")]
    [InlineData("приме[d]няет 2 <b>|4(самоцвет,самоцвета,самоцветов)</b> к ним.", "применяет 2 <b>самоцвета</b> к ним.")]
    [InlineData("получаете 3 <b><b>|4(самоцвет,самоцвета,самоцветов)</b>.</b>", "получаете 3 <b>самоцвета.</b>")]
    [InlineData("вы получаете (1) |4(золотой,золотых,золотых).", "вы получаете (1) золотой.")]
    public void TextsAreTidied(string raw, string expected) => Assert.Equal(expected, HearthstoneJson.Tidy(raw));

    [Theory]
    [InlineData("<b>Battlecry:</b> Get 2 <b>Blood Gems</b>.", "<b>Бойовий клич:</b> Отримайте 2 <b>криваві самоцвіти</b>.")]
    [InlineData("<b>Battlecry:</b> Get 25 <b>Blood Gems</b>.", "<b>Бойовий клич:</b> Отримайте 25 <b>кривавих самоцвітів</b>.")]
    [InlineData("Gain 1 Gold.", "Отримайте 1 золото.")]
    [InlineData("Give a minion +7/+3.", "Дайте істоті +7/+3.")]
    [InlineData("<b>Battlecry:</b> Eat 2 <b>Blood Gems</b>.", null)]
    public void NumbersMayChangeButNotWords(string english, string? expected) =>
        Assert.Equal(expected, BattlegroundsUkrainian.Translate(new BattlegroundsWords("Nobody", english))?.Text);

    [Fact]
    public void AnUnknownNameStaysEnglish()
    {
        Assert.Equal(new BattlegroundsWords("Nobody", "Отримайте 1 золото.", "Сила бурі"), BattlegroundsUkrainian.Translate(new BattlegroundsWords("Nobody", "Gain 1 Gold.", "Power of the Storm")));
        Assert.Equal("Дорожній кабан", BattlegroundsUkrainian.Translate(new BattlegroundsWords("Roadboar", ""))?.Name);
        Assert.Null(BattlegroundsUkrainian.Translate(new BattlegroundsWords("Nobody", "")));
    }

    /// <summary>The same English word is always the same Ukrainian one: what must be in a translation when the word is in the text.</summary>
    private static readonly (string English, string Ukrainian)[] Terms =
    [
        ("battlecr(y|ies)", "бойов\\w+ клич"), ("deathrattle", "передсмертн\\w+ хрип"), ("start of combat", "початок бою"), ("rall(y|ies)", "бойов\\w+ раж|бойовий раж|ражі"), ("avenge", "помста"),
        ("activate", "активація"), ("mission", "ціль"), ("spellcraft", "чародійств"), ("choose one( -| card)", "ви(бір|бором) ефекту"), ("divine shield", "божественн\\w+ щит"),
        ("taunt", "провокаці"), ("reborn", "перерод"), ("windfury", "шаленств\\w+ вітру"), ("venomous", "токсичн"), ("resilient", "стійкіст"), ("stealth", "маскування"),
        ("magnet", "магнет|магніт|магніч"), ("discover", "розкоп"), ("blood gems?\\b(?! barrage)", "кривав\\w+ самоцвіт"), ("bonus keyword", "бонусн\\w+ властив"),
        ("deit(y|ies)", "божеств"), ("trinket", "аксесуар"), ("timewarp\\b", "хрономалі"), ("fodder", "пожив"), ("bount(y|ies)", "винагород"), ("dark gift", "темн\\w+ дар"),
        ("undead", "нежит"), ("demons?\\b", "демон"), ("beasts?\\b", "звір"), ("murlocs?\\b", "мурлок"), ("naga", "наг"), ("pirates?\\b", "пірат"), ("mechs?\\b", "механізм"),
        ("dragons?\\b", "дракон"), ("elementals?\\b", "елементал|стихій"), ("quilboar", "свинобраз"), ("aberration", "аберац"), ("health", "здоров’"), ("gold(en)?\\b", "золот"),
        ("this game", "матч"), ("next turn", "наступного ходу"), ("teammate", "напарник"), ("left-?(most|and)", "крайн\\w+ лів"), ("adjacent", "сусідн"), ("permanent", "назавжди|постійн")
    ];

    [Fact]
    public void EveryTranslationSaysWhatTheCardSays()
    {
        var wrong = new List<string>();
        foreach (var (english, ukrainian) in BattlegroundsUkrainian.Words.Texts)
        {
            string plain = Regex.Replace(ukrainian, "<[^>]+>", "");
            if (english.Count(letter => letter == '#') != plain.Count(letter => letter == '#') || english.Any(char.IsDigit) || plain.Any(char.IsDigit))
                wrong.Add("numbers: " + english);
            if (Regex.IsMatch(plain, "[a-zыэъё]", RegexOptions.IgnoreCase))
                wrong.Add("letters: " + ukrainian);
            // Forms of a word come after a number, and marks are never inside one another.
            if (plain.Count(letter => letter == '[') != Regex.Count(ukrainian, @"(?<=#.*)\[[^\[\]|]+\|[^\[\]|]+\|[^\[\]|]+\]") || !Regex.IsMatch(ukrainian, "^([^<]|<b>[^<]*</b>|<i>([^<]|<b>[^<]*</b>)*</i>)*$"))
                wrong.Add("marks: " + ukrainian);
            wrong.AddRange(Terms.Where(term => Regex.IsMatch(english, $@"\b({term.English})", RegexOptions.IgnoreCase) && !Regex.IsMatch(plain, term.Ukrainian, RegexOptions.IgnoreCase))
                .Select(term => $"{term.English}: {english} — {ukrainian}"));
        }
        Assert.Empty(wrong);
        Assert.DoesNotContain(BattlegroundsUkrainian.Words.Names.Values, name => string.IsNullOrWhiteSpace(name) || Regex.IsMatch(name, "[ыэъё]", RegexOptions.IgnoreCase));
        // Two cards with one name couldn't be told apart.
        Assert.Equal(BattlegroundsUkrainian.Words.Names.Count, BattlegroundsUkrainian.Words.Names.Values.Distinct().Count());
    }

    [Fact]
    public async Task PatchesAreFoundBackAndForthAndOldCardsStayWhenTheSourceIsDown()
    {
        await using var fixture = await CreateAsync();
        var book = fixture.Services.GetRequiredService<BattlegroundsBook>();
        Assert.Null((await book.GetAsync(default)).Pool);

        await book.RefreshAsync(default);
        var state = await book.GetAsync(default);
        Assert.Equal((3, false), (state.Pool!.Build, state.Failed));
        // Build 2 changed nothing, so it isn't a patch.
        Assert.Equal([3], state.Patches.Select(patch => patch.Build));
        Assert.Equal([("Axe", "Axe"), (null, "New"), ("Old", null)], state.Patches[0].Changes.Select(change => (change.Before?.En.Name, change.After?.En.Name)));
        int read = fixture.Battlegrounds.Read;
        await book.RefreshAsync(default);
        Assert.Equal(read, fixture.Battlegrounds.Read);

        // A build without cards is a mistake of the source.
        fixture.Battlegrounds.Pools[4] = [];
        await book.RefreshAsync(default);
        Assert.Equal(3, (await book.GetAsync(default)).Pool!.Build);
        fixture.Battlegrounds.Pools[4] = [Card("Axe", 9), Card("New")];
        await book.RefreshAsync(default);
        Assert.Equal([4, 3], (await book.GetAsync(default)).Patches.Select(patch => patch.Build));

        // After a restart everything is still there, also when the source is down.
        fixture.Battlegrounds.Down = true;
        using var again = new BattlegroundsBook(fixture.Services.GetRequiredService<HappyMix.Application.Abstractions.Stats.IGameFeatureStore>(), fixture.Battlegrounds,
            fixture.Services.GetRequiredService<IClock>(), NullLogger<BattlegroundsBook>.Instance);
        await again.RefreshAsync(default);
        var kept = await again.GetAsync(default);
        Assert.Equal((4, 2, true), (kept.Pool!.Build, kept.Patches.Count, kept.Failed));
    }

    [Fact]
    public async Task MembersSeeTheCardsAndEachPatch()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        const string Path = Base + "games/battlegrounds";
        var empty = (await client.GetFromJsonAsync<BattlegroundsPage>(Path, ApiJson.Options))!;
        Assert.Equal((null, 0, 0), (empty.Build, empty.Cards.Count, empty.Patches.Count));

        await fixture.Services.GetRequiredService<BattlegroundsBook>().RefreshAsync(default);
        var page = (await client.GetFromJsonAsync<BattlegroundsPage>(Path, ApiJson.Options))!;
        Assert.Equal((3, 2, false), (page.Build, page.Cards.Count, page.Failed));
        var patch = Assert.Single(page.Patches);
        Assert.Equal((3, 1, 1, 1), (patch.Build, patch.Added, patch.Removed, patch.Changed));
        var changes = (await client.GetFromJsonAsync<BattlegroundsPatch>(Path + "/patches/3", ApiJson.Options))!.Changes;
        // What nobody translated yet is told apart by having no Ukrainian.
        Assert.Equal(["Дайте істоті +5/+5.", "Дайте істоті +2/+2."], new[] { changes[0].After, changes[0].Before }.Select(card => card!.Uk?.Text));
        Assert.Null(changes[1].After!.Uk);
        Assert.Equal((2, 5), (changes[0].Before!.Attack, changes[0].After!.Attack));
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Path + "/patches/99")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await (await fixture.SignInAsync(null)).GetAsync(Path)).StatusCode);
    }

    [Fact]
    public async Task PicturesAreOurCopiesOfKnownCardsOnly()
    {
        await using var fixture = await CreateAsync();
        await fixture.Services.GetRequiredService<BattlegroundsBook>().RefreshAsync(default);
        var client = await fixture.SignInAsync(Member);
        const string Path = Base + "games/battlegrounds/pictures/";
        foreach (string card in (string[])["BG_Axe/en", "BG_Axe/en", "BG_Old/art?large=true"])
        {
            using var answer = await client.GetAsync(Path + card);
            Assert.Equal((HttpStatusCode.OK, "image/png"), (answer.StatusCode, answer.Content.Headers.ContentType?.MediaType));
        }
        Assert.Equal(["BG_Axe En False", "BG_Old Art True"], fixture.Battlegrounds.Fetched);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Path + "EX1_116/en")).StatusCode);
        Assert.Equal(2, fixture.Battlegrounds.Fetched.Count);
    }

    [Fact]
    public async Task OldPicturesAreFetchedAgainButStayWhenTheSourceIsDown()
    {
        string folder = Directory.CreateTempSubdirectory("battlegrounds").FullName;
        try
        {
            var source = new FakeSource();
            var clock = new Clock();
            using var pictures = new BattlegroundsPictures(source, clock, Options.Create(new StorageOptions { DatabasePath = System.IO.Path.Combine(folder, "a.db") }),
                NullLogger<BattlegroundsPictures>.Instance) { MostBytes = 4 };
            var patch = clock.UtcNow.AddDays(-10);
            Task<byte[]?> Get(string card = "BG_1") => pictures.GetAsync(card, BattlegroundsLook.En, false, patch, default);

            Assert.Equal([0x89, 1], await Get());
            await Get();
            Assert.Single(source.Fetched);
            // After a patch the card may look different; until the source answers the old picture is shown.
            patch = clock.UtcNow = clock.UtcNow.AddHours(1);
            source.Down = true;
            Assert.Equal([0x89, 1], await Get());
            (source.Down, source.Picture) = (false, [0x89, 2]);
            Assert.Equal([0x89, 2], await Get());
            // The source draws it anew some hours later, so it is asked again soon.
            clock.UtcNow = clock.UtcNow.AddHours(13);
            await Get();
            Assert.Equal(4, source.Fetched.Count);
            // The folder doesn't grow for ever: the oldest go first.
            foreach (string card in (string[])["BG_2", "BG_3"])
            {
                clock.UtcNow = clock.UtcNow.AddMinutes(1);
                await Get(card);
            }
            Assert.Equal(["BG_3.En"], Directory.GetFiles(folder, "*", SearchOption.AllDirectories).Select(System.IO.Path.GetFileName));
            Assert.Null(await Get("../a"));
        }
        finally
        {
            Directory.Delete(folder, true);
        }
    }

    private sealed class Clock : IClock
    {
        public DateTimeOffset UtcNow { get; set; } = new(2026, 12, 1, 12, 0, 0, TimeSpan.Zero);
    }

    private static BattlegroundsCard Card(string name, int attack = 1) => new("BG_" + name, BattlegroundsKind.Minion, 1, attack, 1, null, null, ["beast"], [], [], false, null, new(name, name == "Axe" ? $"Give a minion +{attack}/+{attack}." : "Text"), new(name, "Текст"));

    /// <summary>Three builds: the second is like the first, the third has three differences.</summary>
    internal sealed class FakeSource : IBattlegroundsSource
    {
        public Dictionary<int, BattlegroundsCard[]> Pools { get; } = new()
        {
            [1] = [Card("Axe", 2), Card("Old")], [2] = [Card("Axe", 2), Card("Old") with { Ru = new("Старый", "Слова") }], [3] = [Card("Axe", 5), Card("New")]
        };
        public bool Down { get; set; }
        public int Read { get; private set; }

        public Task<IReadOnlyList<int>> BuildsAsync(CancellationToken cancellationToken) =>
            Down ? throw new HttpRequestException("Down.") : Task.FromResult<IReadOnlyList<int>>([.. Pools.Keys.Order()]);

        public Task<BattlegroundsPool> ReadAsync(int build, CancellationToken cancellationToken)
        {
            Read++;
            return Task.FromResult(new BattlegroundsPool(build, DateTimeOffset.UnixEpoch.AddDays(build), Pools[build]));
        }

        public List<string> Fetched { get; } = [];
        public byte[]? Picture { get; set; } = [0x89, 1];

        public Task<byte[]?> PictureAsync(string cardId, BattlegroundsLook look, bool large, CancellationToken cancellationToken)
        {
            Fetched.Add($"{cardId} {look} {large}");
            return Down ? throw new HttpRequestException("Down.") : Task.FromResult(Picture);
        }
    }
}
