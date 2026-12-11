using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Quiet;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Quiet;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Live;

/// <summary>
/// One member's own choices, for the administrators' overview: what they play and from where, game stats sharing, group
/// Live choices on this server, quiet time, and what the bot has recorded for their games (each source's open session and
/// the merged game).
/// </summary>
public sealed record MemberSettings(ulong UserId, PlaySettings Play, bool SharesStats, int SteamAccounts, bool SteamVerified,
    int TellsGroups, int NotifiedGroups, DateTimeOffset? QuietUntil, PlaySession? SteamOpen, PlaySession? DiscordOpen, PlayingNow? Now);

public sealed record GetMemberSettingsQuery(ulong GuildId, IReadOnlyCollection<ulong> UserIds) : IQuery<IReadOnlyList<MemberSettings>>;

internal sealed class MemberSettingsHandler(IPlayTimelineStore timeline, ILiveStore live, IGameStatsStore stats, IPlayerGameStore players,
    IQuietStore quiet, IClock clock) : IQueryHandler<GetMemberSettingsQuery, IReadOnlyList<MemberSettings>>
{
    public async Task<Result<IReadOnlyList<MemberSettings>>> Handle(GetMemberSettingsQuery query, CancellationToken cancellationToken)
    {
        var users = query.UserIds.Distinct().ToArray();
        var sharing = await stats.ListSharingAsync(users);
        var choices = (await live.ListChoicesAsync(users)).Where(choice => choice.GuildId == query.GuildId).ToLookup(choice => choice.UserId);
        var schedules = await quiet.GetManyAsync(users);
        var now = (await timeline.ListNowAsync(users)).ToDictionary(playing => playing.UserId);
        var result = new List<MemberSettings>(users.Length);
        foreach (ulong user in users)
        {
            var steam = await players.ListSteamAsync(user);
            result.Add(new MemberSettings(user, await timeline.GetSettingsAsync(user), sharing.Contains(user), steam.Count,
                steam.Any(account => account.Verified), choices[user].Count(choice => choice.Share), choices[user].Count(choice => choice.Notify),
                schedules.TryGetValue(user, out var schedule) ? QuietHours.Until(schedule, clock.UtcNow) : null,
                await live.GetOpenAsync(user, "steam"), await live.GetOpenAsync(user, "discord"), now.GetValueOrDefault(user)));
        }
        return Result.Success<IReadOnlyList<MemberSettings>>(result);
    }
}
