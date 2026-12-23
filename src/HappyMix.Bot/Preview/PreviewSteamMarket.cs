using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using HappyMix.Application.Abstractions.Inventory;

namespace HappyMix.Bot.Preview;

/// <summary>
/// The Steam Community for the preview: public inventories (<c>steamcommunity.com/inventory/…</c>, with Steam's tags and
/// names in English, Ukrainian or Russian) and market prices (<c>market/priceoverview</c>) are answered here from a
/// made-up catalog, so the inventory page works without the network. Prices move a little each day; a name not in the
/// catalog has no price. Item pictures are drawn by <see cref="Picture"/> at /preview/items/{index}.svg. The National
/// Bank of Ukraine's exchange rates and CSFloat's price list are answered too. Every other request passes through.
/// </summary>
internal sealed class PreviewSteamMarket : DelegatingHandler
{
    /// <summary>Of a real AK-47 | Slate with five stickers and a charm: every sample skin looks like it in the game and in 3D.</summary>
    private const string Certificate = "D9C9631472506BD8C1DEF952D1F1DDE9DDE16101562ADA9951DFBBDCD1D9C96FFCBBDCD1D8C96FFCBBDCD1DBC96FFCBBDCD1DAC96FFCBBCDD1DAC90CE4C41A2CF1E6E4655BEFE79C5902B9E2B1C8A9D17BD8CFD1D9C9FCE49D400F999C41F398E6944D43F299B966EE80D2F0A0";

    /// <summary>One catalog item: game, market name, US dollar price, whether it can be sold, Steam tags and names in Ukrainian and Russian.</summary>
    public sealed record Entry(InventoryGame Game, string Name, decimal Price, bool Marketable, ItemTag[] Tags, string? Uk = null, string? Ru = null)
    {
        public string NameIn(string language) => (language switch { "uk" => Uk, "ru" => Ru, _ => null }) ?? Name.TrimStart('★', ' ');
    }

    /// <summary>What a tag is called in English, Ukrainian and Russian, and its colour.</summary>
    private sealed record Label(string En, string Uk, string Ru, string? Color = null)
    {
        public string In(string language) => language switch { "uk" => Uk, "ru" => Ru, _ => En };
    }

    // Declared before the tables built from them: static fields start in this order.
    private static readonly (string Id, string Name)[] Heroes =
    [
        ("axe", "Axe"), ("juggernaut", "Juggernaut"), ("pudge", "Pudge"), ("crystal_maiden", "Crystal Maiden"), ("invoker", "Invoker"), ("lina", "Lina"),
        ("phantom_assassin", "Phantom Assassin"), ("antimage", "Anti-Mage"), ("sniper", "Sniper"), ("drow_ranger", "Drow Ranger"),
        ("faceless_void", "Faceless Void"), ("nevermore", "Shadow Fiend"), ("terrorblade", "Terrorblade")
    ];

    private static readonly (string Id, string Name, string Type)[] Weapons =
    [
        ("ak47", "AK-47", "CSGO_Type_Rifle"), ("m4a1", "M4A4", "CSGO_Type_Rifle"), ("awp", "AWP", "CSGO_Type_SniperRifle"),
        ("usp_silencer", "USP-S", "CSGO_Type_Pistol"), ("glock", "Glock-18", "CSGO_Type_Pistol"), ("deagle", "Desert Eagle", "CSGO_Type_Pistol")
    ];

    private static readonly Label[] Exteriors =
    [
        new("Factory New", "Прямо з заводу", "Прямо с завода"), new("Minimal Wear", "Трохи поношене", "Немного поношенное"),
        new("Field-Tested", "Після польових випробувань", "После полевых испытаний"), new("Well-Worn", "Поношене", "Поношенное"),
        new("Battle-Scarred", "Зношене в боях", "Закалённое в боях")
    ];

    private static readonly Dictionary<(InventoryGame, string, string), Label> Labels = BuildLabels();

    public static readonly Entry[] Catalog = BuildCatalog();

    private static Dictionary<(InventoryGame, string, string), Label> BuildLabels()
    {
        var labels = new Dictionary<(InventoryGame, string, string), Label>();
        void Add(InventoryGame game, string category, string value, Label label) => labels[(game, category, value)] = label;
        var dota = InventoryGame.Dota2;
        var cs = InventoryGame.Cs2;
        Add(dota, "Hero", "", new("Hero", "Герой", "Герой"));
        Add(dota, "Rarity", "", new("Rarity", "Рідкість", "Редкость"));
        Add(dota, "Quality", "", new("Quality", "Якість", "Качество"));
        Add(dota, "Type", "", new("Type", "Тип", "Тип"));
        Add(dota, "Slot", "", new("Slot", "Слот", "Слот"));
        foreach (var (hero, name) in Heroes)
            Add(dota, "Hero", "npc_dota_hero_" + hero, new(name, name, name));
        Add(dota, "Rarity", "Rarity_Common", new("Common", "Звичайний", "Обычный", "b0c3d9"));
        Add(dota, "Rarity", "Rarity_Uncommon", new("Uncommon", "Незвичайний", "Необычный", "5e98d9"));
        Add(dota, "Rarity", "Rarity_Rare", new("Rare", "Рідкісний", "Редкий", "4b69ff"));
        Add(dota, "Rarity", "Rarity_Mythical", new("Mythical", "Міфічний", "Мифический", "8847ff"));
        Add(dota, "Rarity", "Rarity_Legendary", new("Legendary", "Легендарний", "Легендарный", "d32ce6"));
        Add(dota, "Rarity", "Rarity_Immortal", new("Immortal", "Безсмертний", "Бессмертный", "b28a33"));
        Add(dota, "Rarity", "Rarity_Arcana", new("Arcana", "Аркана", "Аркана", "ade55c"));
        Add(dota, "Quality", "unique", new("Standard", "Стандартний", "Обычный", "d2d2d2"));
        Add(dota, "Quality", "genuine", new("Genuine", "Справжній", "Подлинный", "4d7455"));
        Add(dota, "Quality", "strange", new("Inscribed", "Записаний", "Записанный", "cf6a32"));
        Add(dota, "Type", "wearable", new("Wearable", "Спорядження", "Носимый предмет"));
        Add(dota, "Type", "courier", new("Courier", "Кур'єр", "Курьер"));
        Add(dota, "Type", "treasure_chest", new("Treasure", "Скарбниця", "Сокровищница"));
        Add(dota, "Slot", "weapon", new("Weapon", "Зброя", "Оружие"));
        Add(dota, "Slot", "head", new("Head", "Голова", "Голова"));
        Add(dota, "Slot", "back", new("Back", "Спина", "Спина"));
        Add(dota, "Slot", "arms", new("Arms", "Руки", "Руки"));
        Add(dota, "Slot", "shoulder", new("Shoulder", "Плечі", "Плечи"));
        Add(dota, "Slot", "courier", new("Courier", "Кур'єр", "Курьер"));
        Add(cs, "Type", "", new("Type", "Тип", "Тип"));
        Add(cs, "Weapon", "", new("Weapon", "Зброя", "Оружие"));
        Add(cs, "Exterior", "", new("Exterior", "Зношеність", "Износ"));
        Add(cs, "Quality", "", new("Category", "Категорія", "Категория"));
        Add(cs, "Rarity", "", new("Quality", "Якість", "Качество"));
        Add(cs, "ItemSet", "", new("Collection", "Колекція", "Коллекция"));
        Add(cs, "Type", "CSGO_Type_Rifle", new("Rifle", "Гвинтівка", "Винтовка"));
        Add(cs, "Type", "CSGO_Type_SniperRifle", new("Sniper Rifle", "Снайперська гвинтівка", "Снайперская винтовка"));
        Add(cs, "Type", "CSGO_Type_Pistol", new("Pistol", "Пістолет", "Пистолет"));
        Add(cs, "Type", "CSGO_Type_Knife", new("Knife", "Ніж", "Нож"));
        Add(cs, "Type", "CSGO_Type_WeaponCase", new("Container", "Контейнер", "Контейнер"));
        Add(cs, "Type", "CSGO_Tool_Sticker", new("Sticker", "Наліпка", "Наклейка"));
        Add(cs, "Type", "CSGO_Type_Spray", new("Graffiti", "Графіті", "Граффити"));
        Add(cs, "Type", "CSGO_Type_Collectible", new("Collectible", "Колекційний предмет", "Коллекционный предмет"));
        foreach (var (weapon, name, _) in Weapons)
            Add(cs, "Weapon", "weapon_" + weapon, new(name, name, name));
        Add(cs, "Weapon", "weapon_knife_karambit", new("Karambit", "Керамбіт", "Керамбит"));
        for (int wear = 0; wear < Exteriors.Length; wear++)
            Add(cs, "Exterior", "WearCategory" + wear, Exteriors[wear]);
        Add(cs, "Quality", "normal", new("Normal", "Звичайний", "Обычный", "d2d2d2"));
        Add(cs, "Quality", "strange", new("StatTrak™", "StatTrak™", "StatTrak™", "cf6a32"));
        Add(cs, "Quality", "unusual", new("★", "★", "★", "8650ac"));
        Add(cs, "Rarity", "Rarity_Common_Weapon", new("Consumer Grade", "Ширвжиток", "Ширпотреб", "b0c3d9"));
        Add(cs, "Rarity", "Rarity_Uncommon_Weapon", new("Industrial Grade", "Промислова якість", "Промышленное качество", "5e98d9"));
        Add(cs, "Rarity", "Rarity_Rare_Weapon", new("Mil-Spec Grade", "Армійська якість", "Армейское качество", "4b69ff"));
        Add(cs, "Rarity", "Rarity_Mythical_Weapon", new("Restricted", "Заборонене", "Запрещённое", "8847ff"));
        Add(cs, "Rarity", "Rarity_Legendary_Weapon", new("Classified", "Засекречене", "Засекреченное", "d32ce6"));
        Add(cs, "Rarity", "Rarity_Ancient_Weapon", new("Covert", "Таємне", "Тайное", "eb4b4b"));
        Add(cs, "Rarity", "Rarity_Common", new("Base Grade", "Базового класу", "Базового класса", "b0c3d9"));
        Add(cs, "Rarity", "Rarity_Rare", new("High Grade", "Високого класу", "Высшего класса", "4b69ff"));
        Add(cs, "Rarity", "Rarity_Mythical", new("Remarkable", "Примітний", "Примечательного типа", "8847ff"));
        Add(cs, "ItemSet", "set_community_29", new("The Recoil Collection", "Колекція «Віддача»", "Коллекция «Отдача»"));
        Add(cs, "ItemSet", "set_community_31", new("The Riptide Collection", "Колекція «Riptide»", "Коллекция «Riptide»"));
        Add(cs, "ItemSet", "set_dust_2_2021", new("The 2021 Dust 2 Collection", "Колекція «Dust 2» 2021", "Коллекция «Dust 2» 2021"));
        Add(cs, "ItemSet", "set_mirage_2021", new("The 2021 Mirage Collection", "Колекція «Mirage» 2021", "Коллекция «Mirage» 2021"));
        return labels;
    }

    private static Entry[] BuildCatalog()
    {
        static ItemTag T(string category, string value) => new(category, value);
        static ItemTag[] Dota(string hero, string rarity, string slot, string quality = "unique", string type = "wearable") =>
            hero.Length == 0 ? [T("Quality", quality), T("Rarity", rarity), T("Type", type), T("Slot", slot)]
                : [T("Quality", quality), T("Rarity", rarity), T("Type", type), T("Slot", slot), T("Hero", "npc_dota_hero_" + hero)];
        static ItemTag[] Cs(string type, string? weapon, string rarity, int? wear = null, string quality = "normal", string? set = null)
        {
            var tags = new List<ItemTag> { T("Type", type), T("Quality", quality), T("Rarity", rarity) };
            if (weapon is not null) tags.Add(T("Weapon", "weapon_" + weapon));
            if (wear is { } exterior) tags.Add(T("Exterior", "WearCategory" + exterior));
            if (set is not null) tags.Add(T("ItemSet", set));
            return [.. tags];
        }
        var cs = InventoryGame.Cs2;
        var dota = InventoryGame.Dota2;
        var catalog = new List<Entry>
        {
            new(cs, "★ Karambit | Doppler (Factory New)", 820.00m, true, Cs("CSGO_Type_Knife", "knife_karambit", "Rarity_Ancient_Weapon", 0, "unusual"),
                "★ Керамбіт | Доплер (Прямо з заводу)", "★ Керамбит | Доплер (Прямо с завода)"),
            new(cs, "AWP | Asiimov (Field-Tested)", 96.50m, true, Cs("CSGO_Type_SniperRifle", "awp", "Rarity_Ancient_Weapon", 2),
                "AWP | Азімов (Після польових випробувань)", "AWP | Азимов (После полевых испытаний)"),
            new(cs, "AK-47 | Redline (Field-Tested)", 14.20m, true, Cs("CSGO_Type_Rifle", "ak47", "Rarity_Legendary_Weapon", 2),
                "AK-47 | Червона лінія (Після польових випробувань)", "AK-47 | Красная линия (После полевых испытаний)"),
            new(cs, "Glock-18 | Water Elemental (Minimal Wear)", 6.75m, true, Cs("CSGO_Type_Pistol", "glock", "Rarity_Legendary_Weapon", 1),
                "Glock-18 | Водяний елементаль (Трохи поношене)", "Glock-18 | Водный элементаль (Немного поношенное)"),
            new(cs, "Operation Riptide Case", 8.90m, true, Cs("CSGO_Type_WeaponCase", null, "Rarity_Common"),
                "Кейс операції «Riptide»", "Кейс операции «Хищные воды»"),
            new(cs, "Recoil Case", 0.42m, true, Cs("CSGO_Type_WeaponCase", null, "Rarity_Common"), "Кейс «Віддача»", "Кейс «Отдача»"),
            new(cs, "Sticker | Natus Vincere (Holo) | Paris 2023", 3.10m, true, Cs("CSGO_Tool_Sticker", null, "Rarity_Mythical"),
                "Наліпка | Natus Vincere (голографічна) | Париж 2023", "Наклейка | Natus Vincere (голографическая) | Париж 2023"),
            new(cs, "Sealed Graffiti | GGWP (Shark White)", 0.05m, true, Cs("CSGO_Type_Spray", null, "Rarity_Common"),
                "Запечатане графіті | GGWP (акулячий білий)", "Запечатанный граффити | GGWP (акулий белый)"),
            new(cs, "Service Medal 2024", 0m, false, Cs("CSGO_Type_Collectible", null, "Rarity_Rare"), "Медаль за службу 2024", "Медаль за службу 2024"),
            new(dota, "Golden Basher Blades", 35.00m, true, Dota("faceless_void", "Rarity_Immortal", "weapon", "genuine"),
                "Золоті клинки Башера", "Золотые клинки Башера"),
            new(dota, "Fractal Horns of Inner Abysm", 11.50m, true, Dota("terrorblade", "Rarity_Immortal", "head"),
                "Фрактальні роги внутрішньої безодні", "Фрактальные рога внутренней бездны"),
            new(dota, "Manifold Paradox", 28.40m, true, Dota("phantom_assassin", "Rarity_Arcana", "weapon"), "Різноманітний парадокс", "Многогранный парадокс"),
            new(dota, "Treasure of the Crimson Witness 2024", 1.20m, true, Dota("", "Rarity_Rare", "courier", type: "treasure_chest"),
                "Скарбниця Багряного свідка 2024", "Сокровищница Багрового свидетеля 2024"),
            new(dota, "Mace of Aeons", 4.60m, true, Dota("faceless_void", "Rarity_Mythical", "weapon", "strange"), "Булава еонів", "Булава эонов"),
            new(dota, "Battle Pass Courier", 0m, false, Dota("", "Rarity_Rare", "courier", type: "courier"), "Кур'єр бойової перепустки", "Курьер боевого пропуска")
        };

        // Many more, so the item search has heroes, rarities and pages to show.
        (string En, string Uk, string Ru, decimal Price)[] looks =
        [
            ("Ember", "Жаристий", "Тлеющий", 0.6m), ("Frost", "Морозний", "Морозный", 0.3m), ("Gilded", "Позолочений", "Позолоченный", 2.4m),
            ("Storm", "Грозовий", "Грозовой", 0.9m), ("Shadow", "Тіньовий", "Теневой", 1.6m)
        ];
        (string Slot, string En, string Uk, string Ru)[] slots =
        [
            ("weapon", "Blade", "клинок", "клинок"), ("head", "Helm", "шолом", "шлем"), ("back", "Cape", "плащ", "плащ"),
            ("arms", "Bracers", "наручі", "наручи"), ("shoulder", "Pauldrons", "наплічники", "наплечники")
        ];
        string[] rarities = ["Rarity_Common", "Rarity_Uncommon", "Rarity_Rare", "Rarity_Mythical", "Rarity_Rare", "Rarity_Legendary", "Rarity_Uncommon"];
        int n = 0;
        foreach (var (hero, heroName) in Heroes)
            foreach (var (slot, noun, nounUk, nounRu) in slots)
            {
                var look = looks[(n * 3 + hero.Length) % looks.Length];
                string rarity = rarities[n % rarities.Length];
                decimal price = Math.Round(look.Price * (1 + Array.IndexOf(rarities.Distinct().ToArray(), rarity)) * (1 + n % 4 * 0.35m), 2);
                string quality = n % 9 == 0 ? "genuine" : n % 7 == 0 ? "strange" : "unique";
                catalog.Add(new Entry(dota, $"{look.En} {noun} of the {heroName}", price, n % 23 != 5, Dota(hero, rarity, slot, quality),
                    $"{look.Uk} {nounUk}: {heroName}", $"{look.Ru} {nounRu}: {heroName}"));
                n++;
            }
        string[] skins = ["Slate", "Neon Rider", "Printstream", "Blaze", "Emerald Web", "Ocean Drive"];
        string[] csRarities = ["Rarity_Rare_Weapon", "Rarity_Mythical_Weapon", "Rarity_Legendary_Weapon", "Rarity_Uncommon_Weapon", "Rarity_Common_Weapon"];
        string[] sets = ["set_community_29", "set_community_31", "set_dust_2_2021", "set_mirage_2021"];
        int k = 0;
        foreach (var (weapon, weaponName, type) in Weapons)
            for (int skin = 0; skin < 2; skin++)
                foreach (int wear in new[] { 0, 2, 4 })
                {
                    string skinName = skins[(k / 3 + skin * 2) % skins.Length];
                    string rarity = csRarities[(k / 3) % csRarities.Length];
                    bool statTrak = k % 5 == 1;
                    decimal price = Math.Round((rarity.Length - 14) * 1.7m * (5 - wear) / 3 * (statTrak ? 2.6m : 1) + 0.08m * (k % 7), 2);
                    string prefix = statTrak ? "StatTrak™ " : "";
                    catalog.Add(new Entry(cs, $"{prefix}{weaponName} | {skinName} ({Exteriors[wear].En})", Math.Max(0.03m, price), true,
                        Cs(type, weapon, rarity, wear, statTrak ? "strange" : "normal", sets[(k / 3) % sets.Length]),
                        $"{prefix}{weaponName} | {skinName} ({Exteriors[wear].Uk})", $"{prefix}{weaponName} | {skinName} ({Exteriors[wear].Ru})"));
                    k++;
                }
        return [.. catalog];
    }

    /// <summary>The steady price of a catalog item on a day: a few percent up or down from its base price.</summary>
    public static decimal PriceOn(string name, decimal price, DateOnly day)
    {
        int seed = name.Aggregate(17, (hash, c) => unchecked(hash * 31 + c));
        double wave = Math.Sin(day.DayNumber / 4.0 + (seed & 0xff)) * 0.04 + Math.Sin(day.DayNumber / 17.0 + (seed >> 8 & 0xff)) * 0.06;
        return Math.Round(price * (decimal)(1 + wave), 2);
    }

    /// <summary>
    /// What a preview Steam account holds: a steady pick from the catalog (accounts ending in 04 have private inventories;
    /// account …000, yours, holds everything).
    /// </summary>
    public static IReadOnlyList<Holding> Holdings(string steamId, InventoryGame game)
    {
        int seed = (int)(ulong.Parse(steamId, CultureInfo.InvariantCulture) % 1000);
        return Catalog.Select((item, index) => (item, index)).Where(pair => pair.item.Game == game)
            .Where(pair => seed == 0 || (pair.index * 7 + seed * 3) % 5 != 0 && (pair.index < 15 || (pair.index + seed) % 3 == 0))
            .Select(pair => new Holding(pair.index, pair.item.Price < 5 ? 1 + (pair.index + seed) % 6 : 1)).ToArray();
    }

    public readonly record struct Holding(int Index, int Count);

    public static string Icon(int index) => $"/preview/items/{index}.svg";

    /// <summary>An inventory item for the store, as an English read would give it.</summary>
    public static InventoryItem Item(string steamId, Holding holding)
    {
        var entry = Catalog[holding.Index];
        return new InventoryItem(steamId, entry.Game, entry.Name, entry.NameIn("en"), Icon(holding.Index), holding.Count, entry.Marketable)
        {
            Tags = entry.Tags, Pieces = Enumerable.Range(0, holding.Count).Select(copy => Piece(holding.Index, copy)).OfType<ItemPiece>().ToArray()
        };
    }

    private const string PreviewSticker = "Natus Vincere (Holo) | Paris 2023", PreviewCharm = "Lil' Ava";

    /// <summary>One copy of a weapon, with a float that suits its exterior; some have stickers and a charm.</summary>
    private static ItemPiece? Piece(int index, int copy)
    {
        var entry = Catalog[index];
        if (entry.Game != InventoryGame.Cs2 || entry.Tags.FirstOrDefault(tag => tag.Category == "Exterior") is not { } exterior)
            return null;
        (double from, double to) = exterior.Value[^1] switch { '0' => (0, 0.07), '1' => (0.07, 0.15), '2' => (0.15, 0.38), '3' => (0.38, 0.45), _ => (0.45, 1.0) };
        int seed = index * 37 + copy * 11;
        var stickers = Enumerable.Range(0, index % 3 == 1 ? 1 + index % 4 : 0)
            .Select(place => new ItemExtra(ExtraKind.Sticker, "Sticker | " + PreviewSticker, place == 1 ? 0.3 : 0, null));
        ItemExtra[] charm = index % 5 == 1 ? [new ItemExtra(ExtraKind.Charm, "Charm | " + PreviewCharm, 0, null)] : [];
        return new ItemPiece((31_000_000_000L + index * 100 + copy).ToString(CultureInfo.InvariantCulture), entry.Name, from + (to - from) * (seed % 97 / 97.0), seed % 1000,
            [.. stickers, .. charm]) { Certificate = Certificate };
    }

    /// <summary>What <paramref name="language"/> calls the tags of the given items.</summary>
    public static IReadOnlyList<TagName> TagNames(IEnumerable<Entry> entries, string language) => entries
        .SelectMany(entry => entry.Tags.SelectMany(tag => new[] { (entry.Game, tag.Category, Value: ""), (entry.Game, tag.Category, tag.Value) }))
        .Distinct().Where(Labels.ContainsKey)
        .Select(key => new TagName(key.Game, key.Category, key.Value, language, Labels[key].In(language), Labels[key].Color)).ToArray();

    /// <summary>A made-up item picture: the game's colors, the rarity's colour as a border, and the item's initials.</summary>
    public static string Picture(int index)
    {
        var item = Catalog[index];
        (string from, string to) = item.Game == InventoryGame.Cs2 ? ("#f4a340", "#6b3b12") : ("#e0553f", "#3a1410");
        string rim = item.Tags.FirstOrDefault(tag => tag.Category == "Rarity") is { } rarity && Labels.TryGetValue((item.Game, "Rarity", rarity.Value), out var label)
            && label.Color is { } color ? "#" + color : "#ffffff";
        string initials = string.Concat(item.Name.Replace("StatTrak™ ", "", StringComparison.Ordinal).TrimStart('★', ' ').Split(' ', '|', '-')
            .Where(word => word.Length > 0 && char.IsLetterOrDigit(word[0])).Take(2).Select(word => char.ToUpperInvariant(word[0])));
        return $"""
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="{from}"/><stop offset="1" stop-color="{to}"/></linearGradient></defs>
            <rect width="96" height="96" rx="14" fill="url(#g)"/><rect x="3" y="3" width="90" height="90" rx="12" fill="none" stroke="{rim}" stroke-width="4" opacity=".85"/>
            <path d="M14 70 L48 18 L82 70 Z" fill="#fff" opacity=".12"/>
            <text x="48" y="60" font-family="Segoe UI, Arial, sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">{initials}</text></svg>
            """;
    }

    public static bool IsPrivate(string steamId) => steamId.EndsWith("04", StringComparison.Ordinal);

    /// <summary>CSFloat's cheapest listing with this float or a lower one, in dollars. The better the float, the more it costs; the best ones aren't for sale.</summary>
    public static decimal? ListingPrice(string marketHashName, double wear) =>
        wear >= 0.01 && Catalog.FirstOrDefault(entry => entry.Name == marketHashName) is { } entry
            ? decimal.Truncate(entry.Price * 80 * (1 + (decimal)(1 - wear) / 4)) / 100 : null;

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var uri = request.RequestUri;
        if (uri is { Host: "bank.gov.ua" } && uri.AbsolutePath.Contains("exchange", StringComparison.Ordinal))
            return Task.FromResult(Json(new JsonArray(new JsonObject { ["cc"] = "USD", ["rate"] = 41.82 }, new JsonObject { ["cc"] = "EUR", ["rate"] = 43.65 })));
        if (uri is { Host: "csfloat.com", AbsolutePath: "/api/v1/listings" })
        {
            var wanted = System.Web.HttpUtility.ParseQueryString(uri.Query);
            double wear = double.Parse(wanted["max_float"]!, CultureInfo.InvariantCulture);
            string name = wanted["market_hash_name"]!;
            return Task.FromResult(Json(new JsonObject
            {
                ["data"] = ListingPrice(name, wear) is not { } price ? new JsonArray() : new JsonArray(new JsonObject
                {
                    ["id"] = "1", ["price"] = (long)(price * 100),
                    ["item"] = new JsonObject { ["market_hash_name"] = name, ["float_value"] = wear }
                })
            }));
        }
        if (uri is { Host: "csfloat.com" })
            // A little under Steam, as it is for real. One item isn't listed.
            return Task.FromResult(Json(new JsonArray(Catalog.Where(entry => entry is { Game: InventoryGame.Cs2, Marketable: true }).Skip(1).Select(entry => (JsonNode)new JsonObject
            {
                ["market_hash_name"] = entry.Name, ["quantity"] = 10,
                ["min_price"] = (long)Math.Ceiling(PriceOn(entry.Name, entry.Price, DateOnly.FromDateTime(DateTime.UtcNow)) * 80)
            }).Append(new JsonObject { ["market_hash_name"] = "Charm | " + PreviewCharm, ["quantity"] = 10, ["min_price"] = 215 }).ToArray())));
        if (uri is null || uri.Host != "steamcommunity.com")
            return base.SendAsync(request, cancellationToken);
        string[] parts = uri.AbsolutePath.Trim('/').Split('/');
        var query = System.Web.HttpUtility.ParseQueryString(uri.Query);
        if (parts is ["inventory", var steamId, var app, "2"] && int.TryParse(app, out int appId))
        {
            string language = query["l"] switch { "ukrainian" => "uk", "russian" => "ru", _ => "en" };
            return Task.FromResult(IsPrivate(steamId) ? new HttpResponseMessage(HttpStatusCode.Forbidden) : Json(Inventory(steamId, (InventoryGame)appId, language)));
        }
        if (parts is ["market", "listings", _, _])
            // Steam's market pages are built on its servers now; the preview's pictures aren't Steam images, so none is found.
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("<!DOCTYPE html><html><body></body></html>", Encoding.UTF8, "text/html") });
        if (parts is ["market", "priceoverview"])
        {
            var item = Catalog.FirstOrDefault(entry => entry.Name == query["market_hash_name"] && (int)entry.Game == int.Parse(query["appid"] ?? "0", CultureInfo.InvariantCulture));
            if (item is null || !item.Marketable)
                return Task.FromResult(Json(new JsonObject { ["success"] = false }));
            decimal price = PriceOn(item.Name, item.Price, DateOnly.FromDateTime(DateTime.UtcNow));
            return Task.FromResult(Json(new JsonObject
            {
                ["success"] = true, ["lowest_price"] = "$" + price.ToString("N2", CultureInfo.GetCultureInfo("en-US")),
                ["volume"] = "123", ["median_price"] = "$" + (price * 1.02m).ToString("N2", CultureInfo.GetCultureInfo("en-US"))
            }));
        }
        return base.SendAsync(request, cancellationToken);
    }

    private static JsonObject Inventory(string steamId, InventoryGame game, string language)
    {
        var assets = new JsonArray();
        var descriptions = new JsonArray();
        var properties = new JsonArray();
        long asset = 30_000_000_000L;
        foreach (var (index, count) in Holdings(steamId, game))
        {
            var item = Catalog[index];
            string classId = (4_000_000 + index).ToString(CultureInfo.InvariantCulture);
            var tags = new JsonArray();
            foreach (var tag in item.Tags)
            {
                var name = Labels.GetValueOrDefault((game, tag.Category, tag.Value));
                var category = Labels.GetValueOrDefault((game, tag.Category, ""));
                var json = new JsonObject
                {
                    ["category"] = tag.Category, ["internal_name"] = tag.Value,
                    ["localized_category_name"] = category?.In(language) ?? tag.Category, ["localized_tag_name"] = name?.In(language) ?? tag.Value
                };
                if (name?.Color is { } color)
                    json["color"] = color;
                tags.Add(json);
            }
            descriptions.Add(new JsonObject
            {
                ["classid"] = classId, ["instanceid"] = "0", ["market_hash_name"] = item.Name, ["name"] = item.NameIn(language),
                ["marketable"] = item.Marketable ? 1 : 0, ["tradable"] = 1, ["icon_url"] = Icon(index), ["tags"] = tags
            });
            var pieces = Enumerable.Range(0, count).Select(copy => Piece(index, copy)).ToArray();
            if (pieces.FirstOrDefault() is { Extras.Count: > 0 } worn)
                descriptions[^1]!["descriptions"] = new JsonArray(new JsonObject
                {
                    ["name"] = "sticker_info", ["value"] = string.Concat(worn.Extras.Select(extra => $"<img src=\"#\" title=\"{extra.Kind}: {extra.MarketName[(extra.Kind.ToString().Length + 3)..]}\">"))
                });
            for (int copy = 0; copy < count; copy++)
            {
                if (pieces[copy] is { } piece)
                    properties.Add(new JsonObject
                    {
                        ["assetid"] = asset.ToString(CultureInfo.InvariantCulture), ["asset_properties"] = new JsonArray(
                            new JsonObject { ["propertyid"] = 1, ["int_value"] = piece.Pattern?.ToString(CultureInfo.InvariantCulture) },
                            new JsonObject { ["propertyid"] = 2, ["float_value"] = piece.Wear?.ToString(CultureInfo.InvariantCulture) })
                    });
                assets.Add(new JsonObject { ["appid"] = (int)game, ["contextid"] = "2", ["assetid"] = (asset++).ToString(CultureInfo.InvariantCulture),
                    ["classid"] = classId, ["instanceid"] = "0", ["amount"] = "1" });
            }
        }
        return new JsonObject { ["assets"] = assets, ["descriptions"] = descriptions, ["asset_properties"] = properties, ["total_inventory_count"] = assets.Count, ["success"] = 1 };
    }

    private static HttpResponseMessage Json(JsonNode body) =>
        new(HttpStatusCode.OK) { Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json") };
}
