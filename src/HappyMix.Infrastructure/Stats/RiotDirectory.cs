using System.Net;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Stats;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Stats;

/// <summary>
/// League of Legends through the Riot API (needs <c>Riot:ApiKey</c>, kept in user secrets or the environment) and the
/// champion names from Data Dragon. Every lookup is best effort: errors come back as <see cref="StatsStatus.Error"/> and
/// are logged, never thrown. A card costs four calls plus one per match it doesn't have yet.
/// </summary>
internal sealed partial class RiotDirectory(IHttpClientFactory clients, IConfiguration configuration, ILogger<RiotDirectory> logger) : IRiotDirectory, IDisposable
{
    public const string HttpClientName = "Riot";
    private const string DataDragon = "https://ddragon.leagueoflegends.com/";
    private static readonly TimeSpan ChampionsFor = TimeSpan.FromDays(1);
    private readonly SemaphoreSlim championsLock = new(1);
    private (string Version, IReadOnlyDictionary<int, (string Name, string Key)> Champions)? champions;
    private DateTimeOffset championsAt;

    private string? Key => configuration["Riot:ApiKey"] is { Length: > 0 } key ? key : null;

    public bool Enabled => Key is not null;

    public async Task<StatsFetch<RiotIdentity>> FindAsync(string gameName, string tagLine, string region, CancellationToken cancellationToken)
    {
        if (Key is null)
            return new(StatsStatus.Error, null, "No Riot API key is set (Riot:ApiKey).");
        if (LolStats.Region(region) is not { } server)
            return new(StatsStatus.NoAccount, null, "Unknown server " + region);
        var (status, body, reason) = await GetAsync(
            $"https://{server.AccountCluster}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/{Uri.EscapeDataString(gameName)}/{Uri.EscapeDataString(tagLine)}",
            cancellationToken);
        if (status == HttpStatusCode.NotFound)
            return new(StatsStatus.NoAccount, null, "No account with that Riot ID.");
        if (body is null)
            return new(StatsStatus.Error, null, reason);
        return RiotJson.Identity(body) is { } identity ? new(StatsStatus.Ok, identity) : new(StatsStatus.NoAccount, null, "Riot sent no account.");
    }

    public async Task<int?> CountAramAsync(string puuid, string region, CancellationToken cancellationToken)
    {
        if (Key is null || LolStats.Region(region) is not { } server)
            return null;
        string matches = $"https://{server.Cluster}.api.riotgames.com/lol/match/v5/matches/by-puuid/{Uri.EscapeDataString(puuid)}/ids?start=0&count={LolStats.AramWindow}";
        try
        {
            var (_, latest, _) = await GetAsync(matches, cancellationToken);
            if (latest is null)
                return null;
            var (_, aram, _) = await GetAsync($"{matches}&queue={LolStats.AramQueue}", cancellationToken);
            if (aram is null)
                return null;
            // Both lists are newest first: the ARAM ids that are also among the latest ids.
            return RiotJson.MatchIds(aram).Intersect(RiotJson.MatchIds(latest), StringComparer.Ordinal).Count();
        }
        catch (Exception error) when (error is HttpRequestException or System.Text.Json.JsonException
            || error is TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            return null;
        }
    }

    public async Task<StatsFetch<LolProfile>> GetLolAsync(string puuid, string region, LolProfile? previous, CancellationToken cancellationToken)
    {
        if (Key is null)
            return new(StatsStatus.Error, null, "No Riot API key is set (Riot:ApiKey).");
        if (LolStats.Region(region) is not { } server)
            return new(StatsStatus.NoAccount, null, "Unknown server " + region);
        string platform = $"https://{server.Code}.api.riotgames.com/lol/";
        string cluster = $"https://{server.Cluster}.api.riotgames.com/lol/";
        string id = Uri.EscapeDataString(puuid);
        try
        {
            var data = await ChampionsAsync(cancellationToken);
            var (summonerStatus, summoner, summonerReason) = await GetAsync($"{platform}summoner/v4/summoners/by-puuid/{id}", cancellationToken);
            if (summonerStatus == HttpStatusCode.NotFound)
                return new(StatsStatus.NoAccount, null, $"No League of Legends profile on {server.Name}.");
            if (summoner is null)
                return new(StatsStatus.Error, null, summonerReason);
            var (level, icon) = RiotJson.Summoner(summoner);

            var (_, league, leagueReason) = await GetAsync($"{platform}league/v4/entries/by-puuid/{id}", cancellationToken);
            if (league is null)
                return new(StatsStatus.Error, null, leagueReason);
            var (_, mastery, _) = await GetAsync($"{platform}champion-mastery/v4/champion-masteries/by-puuid/{id}/top?count=5", cancellationToken);
            var (_, ids, idsReason) = await GetAsync($"{cluster}match/v5/matches/by-puuid/{id}/ids?start=0&count={LolStats.MatchesPerFetch}", cancellationToken);
            if (ids is null)
                return new(StatsStatus.Error, null, idsReason);

            var known = (previous?.Matches ?? []).ToDictionary(match => match.MatchId, StringComparer.Ordinal);
            var latest = RiotJson.MatchIds(ids).ToList();
            // Older saved matches (past the latest ids) that were kept before every player was: read once more too, so
            // they get their teammates and opponents without waiting for new games.
            var toRead = latest.Concat(known.Values.Where(match => match.Players.Count == 0 && !latest.Contains(match.MatchId))
                .OrderByDescending(match => match.StartedAt).Select(match => match.MatchId)).ToList();
            var matches = new List<LolMatch>();
            foreach (string matchId in toRead)
            {
                // Matches saved before every player was kept are read once more, so they get their players.
                if (known.TryGetValue(matchId, out var saved) && saved.Players.Count > 0)
                {
                    matches.Add(saved);
                    continue;
                }
                var (_, match, matchReason) = await GetAsync($"{cluster}match/v5/matches/{Uri.EscapeDataString(matchId)}", cancellationToken);
                if (match is null)
                {
                    // Out of calls for now (or Riot is slow): the card shows what it has, the next refresh reads the rest.
                    LogMatchSkipped(logger, matchId, matchReason ?? "no answer");
                    break;
                }
                if (RiotJson.Match(match, puuid, data.Champions) is { } line)
                    matches.Add(line);
            }

            string riotId = previous?.RiotId ?? "";
            return new(StatsStatus.Ok, new LolProfile(puuid, riotId, server.Code, level, icon, data.Version, RiotJson.Ranks(league), matches,
                mastery is null ? previous?.Mastery ?? [] : RiotJson.Mastery(mastery, data.Champions)));
        }
        catch (System.Text.Json.JsonException error)
        {
            LogFailed(logger, error.Message);
            return new(StatsStatus.Error, null, "Riot sent an answer that couldn't be read.");
        }
    }

    /// <summary>The newest champion list from Data Dragon, kept for a day; the last good one (or none) when it can't be read.</summary>
    private async Task<(string? Version, IReadOnlyDictionary<int, (string Name, string Key)> Champions)> ChampionsAsync(CancellationToken cancellationToken)
    {
        if (champions is { } fresh && DateTimeOffset.UtcNow - championsAt < ChampionsFor)
            return fresh;
        await championsLock.WaitAsync(cancellationToken);
        try
        {
            if (champions is { } loaded && DateTimeOffset.UtcNow - championsAt < ChampionsFor)
                return loaded;
            var client = clients.CreateClient(HttpClientName);
            string? version = RiotJson.LatestVersion(await client.GetStringAsync(DataDragon + "api/versions.json", cancellationToken));
            if (version is null)
                return (null, champions?.Champions ?? new Dictionary<int, (string, string)>());
            var list = RiotJson.Champions(await client.GetStringAsync($"{DataDragon}cdn/{version}/data/en_US/champion.json", cancellationToken));
            champions = (version, list);
            championsAt = DateTimeOffset.UtcNow;
            return champions.Value;
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            LogFailed(logger, "Data Dragon: " + error.Message);
            return (champions?.Version, champions?.Champions ?? new Dictionary<int, (string, string)>());
        }
        finally
        {
            championsLock.Release();
        }
    }

    /// <summary>One Riot API call: the body on success, otherwise the status and why (never the key).</summary>
    private async Task<(HttpStatusCode? Status, string? Body, string? Reason)> GetAsync(string url, CancellationToken cancellationToken)
    {
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.Add("X-Riot-Token", Key);
            using var response = await clients.CreateClient(HttpClientName).SendAsync(request, cancellationToken);
            if (response.IsSuccessStatusCode)
                return (response.StatusCode, await response.Content.ReadAsStringAsync(cancellationToken), null);
            string reason = response.StatusCode switch
            {
                HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => "Riot refused the API key (development keys expire every 24 hours).",
                HttpStatusCode.TooManyRequests => "Riot's rate limit was reached; try again in a couple of minutes.",
                HttpStatusCode.NotFound => "Not found.",
                _ => $"Riot answered {(int)response.StatusCode}."
            };
            if (response.StatusCode != HttpStatusCode.NotFound)
                LogFailed(logger, $"{new Uri(url).AbsolutePath}: {reason}");
            return (response.StatusCode, null, reason);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            LogFailed(logger, error.Message);
            return (null, null, "Riot didn't answer.");
        }
    }

    public void Dispose() => championsLock.Dispose();

    [LoggerMessage(Level = LogLevel.Warning, Message = "Riot API call failed: {Reason}")]
    private static partial void LogFailed(ILogger logger, string reason);

    [LoggerMessage(Level = LogLevel.Information, Message = "Riot match {MatchId} was left for the next refresh: {Reason}")]
    private static partial void LogMatchSkipped(ILogger logger, string matchId, string reason);
}
