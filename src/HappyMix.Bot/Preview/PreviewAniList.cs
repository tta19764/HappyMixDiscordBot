using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Anime;

namespace HappyMix.Bot.Preview;

/// <summary>
/// AniList's seasons for the preview: real titles with made-up times around the moment the preview starts, among them ones
/// without a known length, a month or a date. It also knows these titles one by one, for the watchlists. Every other
/// request passes through.
/// </summary>
internal sealed partial class PreviewAniList : DelegatingHandler
{
    private static readonly DateTimeOffset Start = DateTimeOffset.UtcNow;
    private static readonly AnimeSeason This = AnimeRules.SeasonOf(Start), Next = AnimeRules.After(This);

    /// <param name="Aired">Episodes that are out.</param>
    /// <param name="Hours">When the next episode airs, from the start; the others are a week apart.</param>
    /// <param name="Day">The first day in the next season: its month (1 to 3, or later for what comes after it) and day; 0 while it isn't known.</param>
    /// <param name="Years">Only the year is known: this many after the next season's.</param>
    private sealed record Sample(int Id, string Cover, string? English, string Romaji, string? Format, string Status, int? Episodes, string[] Genres, int? Score,
        int Aired = 0, double? Hours = null, (int Month, int Day)? Day = null, bool Older = false, int? Years = null);

    private static readonly Sample[] Now =
    [
        new(195604, "bx195604-tSZcfKbVqSEG.jpg", "Black Clover Season 2", "Black Clover 2nd Season", "TV", "RELEASING", 13, ["Action", "Fantasy"], 88, 9, 3),
        new(189123, "bx189123-0secXELIhkIW.jpg", "Blue Box Season 2", "Ao no Hako Season 2", "TV", "RELEASING", 12, ["Romance", "Slice of Life", "Sports"], 83, 11, 26),
        new(195516, "bx195516-MJpUZlOberqH.jpg", "The Apothecary Diaries Season 3", "Kusuriya no Hitorigoto 3rd Season", "TV", "FINISHED", 12, ["Drama", "Mystery"], 84, 12),
        new(178083, "bx178083-bg7pg6TCHwtG.jpg", "Tokyo Revengers: War of the Three Titans Arc", "Tokyo Revengers: Santen Sensou-hen", "TV", "RELEASING", null, ["Action", "Drama", "Romance"], 77, 9, 98),
        new(207191, "bx207191-VgkIzfH92WoZ.jpg", "Hello, I am a Witch and my Crush Wants me to Make a Love Potion!", "Doumo, Suki na Hito ni Horegusuri wo Irai Sareta Majo desu.", "TV", "RELEASING", 12,
            ["Fantasy", "Romance"], 79, 7, 74),
        new(159042, "bx159042-GGFwlDskc5vR.png", "Reincarnated as a Sword Season 2", "Tensei Shitara Ken Deshita 2nd Season", "ONA", "HIATUS", 12, ["Action", "Adventure", "Fantasy"], 75, 5),
        new(202282, "bx202282-gGj9USPkRIJ6.jpg", "Disney Twisted-Wonderland: The Animation - Episode of Savanaclaw", "Disney Twisted-Wonderland: THE ANIMATION - Season 2: EPISODE of SAVANACLAW", "ONA", "RELEASING", 8,
            ["Adventure", "Fantasy"], 68, 3, 166),
        new(160275, "bx160275-cBOWJpcCGeMq.jpg", null, "Made in Abyss: Mezameru Shinpi", "MOVIE", "FINISHED", 1, ["Adventure", "Drama", "Fantasy"], 80, 1),
        new(218011, "bx218011-dPgr1MlfSuhH.jpg", null, "Tanuki to Kitsune (TV)", "TV_SHORT", "RELEASING", null, ["Comedy", "Slice of Life"], null, 12, 122),
        new(21, "bx21-ELSYx3yMPcKM.jpg", "ONE PIECE", "ONE PIECE", "TV", "RELEASING", null, ["Action", "Adventure", "Comedy", "Drama"], 87, 1180, 50, Older: true)
    ];

    private static readonly Sample[] Later =
    [
        new(177704, "bx177704-f2TBC7j9d7ug.png", "MASHLE: MAGIC AND MUSCLES The Tri-Magicathlon Divine Visionary Final Exam Arc", "MASHLE: Sanma Taisou Shinkakusha Saishuu Shiken-hen", "TV", "NOT_YET_RELEASED", null,
            ["Action", "Comedy", "Fantasy"], null, Day: (1, 10)),
        new(186822, "bx186822-B2zr3LYps5Zh.png", "The Guy She Was Interested In Wasn't a Guy At All", "Ki ni Natteru Hito ga Otoko ja Nakatta", "TV", "NOT_YET_RELEASED", 12, ["Music", "Romance"], null, Day: (1, 8)),
        new(189323, "bx189323-gHXhqIOBUY8F.jpg", "Shangri-La Frontier Season 3", "Shangri-La Frontier 3rd Season", "TV", "NOT_YET_RELEASED", null, ["Action", "Adventure", "Comedy"], null, Day: (1, 10)),
        new(171630, "bx171630-JDUHqR6V2prg.jpg", "THE ONE PIECE", "THE ONE PIECE", "ONA", "NOT_YET_RELEASED", 7, ["Adventure"], null, Day: (2, 4)),
        new(197620, "bx197620-COEsbB1otIdR.png", "Sekiro: No Defeat", "SEKIRO: NO DEFEAT", "TV", "NOT_YET_RELEASED", 8, ["Action", "Adventure", "Fantasy"], null, Day: (1, 6)),
        new(210073, "bx210073-ZyVP60Cn7pLJ.jpg", null, "Golden Kamuy: Saishuushou - Bousou Ressha-hen", null, "NOT_YET_RELEASED", null, ["Action", "Adventure", "Comedy"], null),
        new(190244, "bx190244-u2yo4hPmVp6Z.png", null, "Date A Live F Last Date", "MOVIE", "NOT_YET_RELEASED", 1, ["Action", "Comedy"], null, Day: (3, 26)),
        new(205907, "bx205907-kwoIib8HTf1r.jpg", "Huo Wang", "Huo Wang", "ONA", "RELEASING", 18, ["Adventure", "Drama", "Horror"], 64, 2, 60),
        new(217129, "bx217129-x2C0uapG6aia.png", null, "Aware! Meisaku-kun", "TV_SHORT", "NOT_YET_RELEASED", null, ["Comedy"], null, Day: (1, 0))
    ];

    /// <summary>Announced for after the next season.</summary>
    private static readonly Sample[] Announced =
    [
        new(198966, "bx198966-dcwU6MBGgbwH.png", "DAN DA DAN Season 3", "Dandadan 3rd Season", "TV", "NOT_YET_RELEASED", null, ["Action", "Comedy", "Drama"], null, Day: (7, 0)),
        new(171952, "bx171952-BJFSnfUfmlc0.png", "The Eminence in Shadow: Lost Echoes", "Kage no Jitsuryokusha ni Naritakute!: Zankyou-hen", "MOVIE", "NOT_YET_RELEASED", 1, ["Action", "Comedy", "Fantasy"], null, Day: (5, 0)),
        new(209939, "bx209939-g2Njkml1rheG.jpg", null, "Sousou no Frieren 3rd Season", "TV", "NOT_YET_RELEASED", null, ["Adventure", "Drama", "Fantasy"], null, Day: (10, 0)),
        new(186712, "bx186712-d5I2TjUQcHuI.jpg", null, "Bocchi the Rock! 2nd Season", "TV", "NOT_YET_RELEASED", null, ["Comedy", "Music", "Slice of Life"], null),
        new(211496, "bx211496-zBucCHCPFFgy.png", "Kagurabachi", "Kagurabachi", "TV", "NOT_YET_RELEASED", null, ["Action", "Drama", "Fantasy"], null, Day: (4, 3)),
        new(195200, "bx195200-wJaLJ4mDDKGc.png", "Demon Slayer: Kimetsu no Yaiba Infinity Castle Part 2", "Kimetsu no Yaiba: Mugenjou-hen Movie 2", "MOVIE", "NOT_YET_RELEASED", 1, ["Action", "Adventure", "Drama"], null),
        new(204429, "bx204429-9scYA2ab3Zz3.jpg", null, "Chainsaw Man: Shikaku-hen", "TV", "NOT_YET_RELEASED", null, ["Action", "Drama", "Horror"], null, Years: 0),
        new(213846, "bx213846-M5s9a58Vng7Q.png", "Solo Leveling: Beyond the System", "Ore dake Level Up na Ken: Beyond the System", "MOVIE", "NOT_YET_RELEASED", 1, ["Action", "Fantasy"], null, Years: 1),
        new(174871, "bx174871-P6gzt4IJ4sFd.jpg", null, "Haikyuu!!: VS Chiisana Kyojin", "MOVIE", "NOT_YET_RELEASED", 1, ["Comedy", "Drama", "Sports"], null, Day: (6, 4))
    ];

    private static readonly Sample[] All = [.. Now, .. Later, .. Announced];

    /// <summary>What Hikka and Shikimori call them. In the preview an anime has the same number on every site.</summary>
    private static readonly Dictionary<int, (string? Ukrainian, string? Russian)> Names = new()
    {
        [195604] = ("Чорна конюшина - 2 сезон", "Чёрный клевер 2"),
        [189123] = ("Блакитна скринька - 2 сезон", "Голубая шкатулка 2"),
        [195516] = ("Монолог травниці - 3 сезон", "Монолог фармацевта 3"),
        [178083] = ("Токійські месники: Арка війни Трьох титанів", "Токийские мстители: Битва трёх небожителей"),
        [207191] = ("Любовне зілля для коханого", "Я ведьма, которую возлюбленный попросил создать любовное зелье"),
        [159042] = ("Переродження мечем - 2 сезон", "О моём перерождении в меч 2"),
        [202282] = (null, "Искажённая страна чудес: Эпизод Саванакло"),
        [160275] = ("Зроблено в Безодні: Таємниця пробудження", "Созданный в Бездне: Тайна пробуждения"),
        [218011] = ("Єнот і лисиця", "Тануки и лис"),
        [21] = ("Ван Піс", "Ван-Пис"),
        [177704] = ("Машл: Магія та м'язи - 2 сезон, 2 частина", "Магия и мускулы: Турнир трёх магий — Финальный экзамен на звание Вестника Бога"),
        [186822] = ("Хлопець, який їй сподобався, — не хлопець", "Парень, которым она увлечена, на самом деле не парень"),
        [189323] = ("Рубіж Шанґрі-Ла: Поціновувач ігрошлаку кидає виклик божественній грі - 3 сезон", "Рубеж Шангри-Ла: Любитель игрошлака бросает вызов топ-игре 3"),
        [171630] = ("Ван Піс", "Ван-Пис"),
        [197620] = (null, "Сэкиро: Без поражения"),
        [210073] = ("Золоте божество: Арка некерованого потяга", "Золотое божество: Неуправляемый поезд"),
        [190244] = (null, "Рандеву с жизнью F: Последнее свидание"),
        [205907] = (null, "Пылающий огонь"),
        [198966] = ("Дандадан - 3 сезон", "Дандадан 3"),
        [171952] = ("Сходження в тіні: Загублене відлуння", "Восхождение в тени! Реверберация"),
        [209939] = ("Проводжальниця Фрірен - 3 сезон", "Провожающая в последний путь Фрирен: Золотая земля"),
        [186712] = ("Самітниця-рокерка! - 2 сезон", "Одинокий рокер! 2"),
        [211496] = ("Каґурабачі", "Кагурабати"),
        [195200] = ("Убивця демонів: Замок нескінченності Фільм 2", "Клинок, рассекающий демонов: Бесконечный замок 2"),
        [204429] = ("Людина-бензопила: Арка Найманих убивць", "Человек-бензопила: Наёмные убийцы"),
        [213846] = ("Тільки я візьму новий рівень: Поза системою", "Поднятие уровня в одиночку: За гранью системы"),
        [174871] = (null, "Волейбол!! Против Маленького Гиганта")
    };

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (request is { RequestUri.Host: "api.hikka.io" })
            return Reply(request, new JsonArray(Names.Select(item => (JsonNode)new JsonObject { ["mal_id"] = item.Key, ["title_ua"] = item.Value.Ukrainian }).ToArray()));
        if (request is { RequestUri.Host: "shikimori.io" })
            return Reply(request, new JsonObject { ["data"] = new JsonObject { ["animes"] = new JsonArray(Names.Select(item =>
                (JsonNode)new JsonObject { ["malId"] = item.Key.ToString(CultureInfo.InvariantCulture), ["russian"] = item.Value.Russian }).ToArray()) } });
        if (request is not { RequestUri.Host: "graphql.anilist.co", Content: { } content })
            return await base.SendAsync(request, cancellationToken);
        using var asked = JsonDocument.Parse(await content.ReadAsStringAsync(cancellationToken));
        string query = asked.RootElement.GetProperty("query").GetString() ?? "";
        asked.RootElement.TryGetProperty("variables", out var values);
        if (Answer(query, values) is not { } data)
            return await base.SendAsync(request, cancellationToken);
        return Reply(request, new JsonObject { ["data"] = data });
    }

    private static HttpResponseMessage Reply(HttpRequestMessage request, JsonNode answer) =>
        new(HttpStatusCode.OK) { Content = new StringContent(answer.ToJsonString(), Encoding.UTF8, "application/json"), RequestMessage = request };

    private static JsonObject? Answer(string query, JsonElement values)
    {
        if (query.Contains("seasonYear: $year", StringComparison.Ordinal))
        {
            bool next = values.GetProperty("year").GetInt32() == Next.Year && values.GetProperty("season").GetString() == (Next.Name == SeasonName.Autumn ? "FALL" : Next.Name.ToString().ToUpperInvariant());
            return Page("media", (next ? Later : Now.Where(sample => !sample.Older)).Select(Media));
        }
        if (query.Contains("status: RELEASING", StringComparison.Ordinal))
            return Page("media", Now.Where(sample => sample is { Status: "RELEASING", Hours: not null }).Select(Media));
        if (query.Contains("airingAt_greater: $from", StringComparison.Ordinal) && !query.Contains("mediaId", StringComparison.Ordinal))
            return Page("airingSchedules", Now.Concat(Later).SelectMany(Schedule).OrderBy(episode => episode.At).Select(episode => new JsonObject
            {
                ["episode"] = episode.Number, ["airingAt"] = episode.At.ToUnixTimeSeconds(), ["media"] = Media(episode.Sample)
            }));
        if (query.Contains("status: NOT_YET_RELEASED", StringComparison.Ordinal))
            return Page("media", Later.Concat(Announced).Where(sample => sample.Status == "NOT_YET_RELEASED").Select(Media));
        // One title by its id; One Piece is asked about for real, as before.
        return OneTitle().Match(query) is { Success: true } one && int.TryParse(one.Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture, out int id) && id != 21
            && All.FirstOrDefault(sample => sample.Id == id) is { } known ? new JsonObject { ["Media"] = Media(known) } : null;
    }

    private static JsonObject Page(string name, IEnumerable<JsonObject> items) => new()
    {
        ["Page"] = new JsonObject { ["pageInfo"] = new JsonObject { ["hasNextPage"] = false }, [name] = new JsonArray(items.Select(item => (JsonNode)item).ToArray()) }
    };

    private static IEnumerable<(Sample Sample, int Number, DateTimeOffset At)> Schedule(Sample sample) => sample.Hours is not { } hours ? []
        : Enumerable.Range(-1, 4).Select(week => (Sample: sample, Number: sample.Aired + 1 + week, At: Whole(Start.AddHours(hours + week * 168))))
            .Where(episode => episode.Number > 0 && episode.Number <= (sample.Episodes ?? int.MaxValue) && episode.At > Start.AddDays(-1) && episode.At < Start.AddDays(9));

    /// <summary>Episodes air at round times.</summary>
    private static DateTimeOffset Whole(DateTimeOffset at) => new(at.Year, at.Month, at.Day, at.Hour, 30, 0, TimeSpan.Zero);

    private static JsonObject Media(Sample sample)
    {
        var first = new DateTime(Next.Year, (int)Next.Name * 3 + 1, 1, 0, 0, 0, DateTimeKind.Unspecified).AddMonths((sample.Day?.Month ?? 1) - 1).AddDays(Math.Max(1, sample.Day?.Day ?? 1) - 1);
        // The night in Tokyo when a day begins there.
        DateTimeOffset? nextAt = sample.Hours is { } hours ? Whole(Start.AddHours(hours)) : sample.Day is { Day: > 0 } ? new DateTimeOffset(first, TimeSpan.FromHours(9)) : null;
        var began = sample.Status != "NOT_YET_RELEASED" ? Start.AddDays(-7.0 * Math.Min(sample.Aired, 12)).Date : (DateTime?)null;
        return new JsonObject
        {
            ["id"] = sample.Id, ["idMal"] = sample.Id, ["countryOfOrigin"] = sample.Id == 205907 ? "CN" : "JP", ["isAdult"] = false, ["title"] = new JsonObject { ["english"] = sample.English, ["romaji"] = sample.Romaji },
            ["format"] = sample.Format, ["status"] = sample.Status, ["episodes"] = sample.Episodes, ["duration"] = sample.Format == "TV_SHORT" ? 3 : sample.Format == "MOVIE" ? 71 : 24,
            ["startDate"] = new JsonObject
            {
                ["year"] = began?.Year ?? (sample.Years is { } years ? Next.Year + years : sample.Day is null ? null : first.Year), ["month"] = began?.Month ?? (sample.Day is null ? null : first.Month),
                ["day"] = began?.Day ?? (sample.Day is { Day: > 0 } ? first.Day : null)
            },
            ["nextAiringEpisode"] = nextAt is { } at ? new JsonObject { ["episode"] = sample.Aired + 1, ["airingAt"] = at.ToUnixTimeSeconds() } : null,
            ["coverImage"] = new JsonObject { ["large"] = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/" + sample.Cover },
            ["genres"] = new JsonArray(sample.Genres.Select(genre => (JsonNode)genre).ToArray()), ["averageScore"] = sample.Score, ["seasonYear"] = first.Year,
            ["popularity"] = 200_000 - 1000 * Array.FindIndex(All, item => item.Id == sample.Id), ["siteUrl"] = $"https://anilist.co/anime/{sample.Id}"
        };
    }

    [GeneratedRegex(@"\bMedia\(id: (\d+), type: ANIME\)", RegexOptions.CultureInvariant)]
    private static partial Regex OneTitle();
}
