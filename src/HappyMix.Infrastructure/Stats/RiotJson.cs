using System.Text.Json;
using HappyMix.Application.Abstractions.Stats;

namespace HappyMix.Infrastructure.Stats;

/// <summary>Reads the Riot API's and Data Dragon's JSON answers. Missing fields read as zero or null, never throw.</summary>
internal static class RiotJson
{
    /// <summary>Champion names by Riot's numeric id: the shown name (Wukong) and the picture name (MonkeyKing).</summary>
    public static IReadOnlyDictionary<int, (string Name, string Key)> Champions(string json)
    {
        var result = new Dictionary<int, (string, string)>();
        using var document = JsonDocument.Parse(json);
        if (!document.RootElement.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Object)
            return result;
        foreach (var champion in data.EnumerateObject())
            if (int.TryParse(Text(champion.Value, "key"), out int id))
                result[id] = (Text(champion.Value, "name") ?? champion.Name, Text(champion.Value, "id") ?? champion.Name);
        return result;
    }

    /// <summary>The newest Data Dragon version from versions.json.</summary>
    public static string? LatestVersion(string json)
    {
        using var document = JsonDocument.Parse(json);
        return document.RootElement.ValueKind == JsonValueKind.Array && document.RootElement.GetArrayLength() > 0
            ? document.RootElement[0].GetString()
            : null;
    }

    public static RiotIdentity? Identity(string json)
    {
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        return Text(root, "puuid") is { Length: > 0 } puuid ? new RiotIdentity(puuid, Text(root, "gameName") ?? "", Text(root, "tagLine") ?? "") : null;
    }

    public static (int? Level, int? Icon) Summoner(string json)
    {
        using var document = JsonDocument.Parse(json);
        return (Number(document.RootElement, "summonerLevel"), Number(document.RootElement, "profileIconId"));
    }

    /// <summary>Ranked entries (league-v4 entries by puuid): Solo/Duo and Flex, other queues left out.</summary>
    public static IReadOnlyList<LolRank> Ranks(string json)
    {
        using var document = JsonDocument.Parse(json);
        if (document.RootElement.ValueKind != JsonValueKind.Array)
            return [];
        var result = new List<LolRank>();
        foreach (var entry in document.RootElement.EnumerateArray())
            if (Text(entry, "queueType") is "RANKED_SOLO_5x5" or "RANKED_FLEX_SR" && Text(entry, "tier") is { Length: > 0 } tier)
            {
                bool apex = tier is "MASTER" or "GRANDMASTER" or "CHALLENGER";
                result.Add(new LolRank(Text(entry, "queueType")!, tier, apex ? null : Text(entry, "rank"), Number(entry, "leaguePoints") ?? 0,
                    Number(entry, "wins") ?? 0, Number(entry, "losses") ?? 0, Bool(entry, "hotStreak")));
            }
        return result.OrderBy(rank => rank.Queue == "RANKED_SOLO_5x5" ? 0 : 1).ToArray();
    }

    public static IReadOnlyList<LolMastery> Mastery(string json, IReadOnlyDictionary<int, (string Name, string Key)> champions)
    {
        using var document = JsonDocument.Parse(json);
        if (document.RootElement.ValueKind != JsonValueKind.Array)
            return [];
        var result = new List<LolMastery>();
        foreach (var entry in document.RootElement.EnumerateArray())
        {
            if (Number(entry, "championId") is not { } id)
                continue;
            var (name, key) = champions.TryGetValue(id, out var known) ? known : ("#" + id, "");
            long? last = Long(entry, "lastPlayTime");
            result.Add(new LolMastery(name, key, Number(entry, "championLevel") ?? 0, Number(entry, "championPoints") ?? 0,
                last is > 0 ? DateTimeOffset.FromUnixTimeMilliseconds(last.Value) : null));
        }
        return result;
    }

    /// <summary>The match ids answer of match-v5: a plain array of strings.</summary>
    public static IReadOnlyList<string> MatchIds(string json)
    {
        using var document = JsonDocument.Parse(json);
        return document.RootElement.ValueKind == JsonValueKind.Array
            ? document.RootElement.EnumerateArray().Select(item => item.GetString()).OfType<string>().ToArray()
            : [];
    }

    /// <summary>One match-v5 match from the side of the player <paramref name="puuid"/>; null when they aren't in it.</summary>
    public static LolMatch? Match(string json, string puuid, IReadOnlyDictionary<int, (string Name, string Key)> champions)
    {
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        if (!root.TryGetProperty("info", out var info) || !info.TryGetProperty("participants", out var participants)
            || participants.ValueKind != JsonValueKind.Array)
            return null;
        string matchId = root.TryGetProperty("metadata", out var metadata) && Text(metadata, "matchId") is { } id
            ? id
            : $"{Text(info, "platformId")}_{Long(info, "gameId")}";
        var me = participants.EnumerateArray().FirstOrDefault(player => Text(player, "puuid") == puuid);
        if (me.ValueKind != JsonValueKind.Object)
            return null;

        long start = Long(info, "gameStartTimestamp") ?? Long(info, "gameCreation") ?? 0;
        // Before patch 11.20 gameDuration was in milliseconds; matches since then have gameEndTimestamp and seconds.
        long duration = Long(info, "gameDuration") ?? 0;
        if (Long(info, "gameEndTimestamp") is null)
            duration /= 1000;
        string key = Text(me, "championName") ?? "";
        string name = Number(me, "championId") is { } championId && champions.TryGetValue(championId, out var champion) ? champion.Name : key;
        if (key.Length == 0 && champions.TryGetValue(Number(me, "championId") ?? -1, out var byId))
            key = byId.Key;
        int[] items = Enumerable.Range(0, 7).Select(slot => Number(me, "item" + slot) ?? 0).ToArray();
        return new LolMatch(matchId, DateTimeOffset.FromUnixTimeMilliseconds(start), (int)duration, Number(info, "queueId") ?? 0, Bool(me, "win"),
            name, key, Number(me, "kills") ?? 0, Number(me, "deaths") ?? 0, Number(me, "assists") ?? 0,
            (Number(me, "totalMinionsKilled") ?? 0) + (Number(me, "neutralMinionsKilled") ?? 0), Number(me, "visionScore") ?? 0, items,
            Number(me, "goldEarned") ?? 0, Number(me, "totalDamageDealtToChampions") ?? 0, Text(me, "teamPosition") is { Length: > 0 } position ? position : null)
        {
            Team = Number(me, "teamId") ?? 0
        };
    }

    private static string? Text(JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static int? Number(JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number
            && value.TryGetInt32(out int number) ? number : null;

    private static long? Long(JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number
            && value.TryGetInt64(out long number) ? number : null;

    private static bool Bool(JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;
}
