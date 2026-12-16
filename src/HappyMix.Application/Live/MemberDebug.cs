using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Application.Abstractions.Quiet;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Activity;
using HappyMix.Application.Guilds;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Live;

/// <summary>
/// Everything the bot keeps about one member on a server, for the administrators' per-member page: linked Discord accounts,
/// Steam and Riot accounts, stats cards with the last lookup's answer, settings, availability, do-not-disturb, voice
/// habits, activity, coins, groups, newcomer state and inventory checks. For finding out why something doesn't show.
/// </summary>
public sealed record GetMemberDebugQuery(ulong GuildId, ulong UserId) : IQuery<MemberDebug>;

/// <param name="Member">The member the server's data is kept under (the representative of linked Discord accounts).</param>
/// <param name="LinkedAccounts">Every Discord account linked with this one, this one included.</param>
public sealed record MemberDebug(ulong UserId, ulong Member, IReadOnlyList<ulong> LinkedAccounts, UserProfile? Profile, MemberSettings Settings,
    IReadOnlyList<SteamAccount> Steam, IReadOnlyList<RiotAccount> Riot, bool SharesStats, IReadOnlyList<CachedStats> Cards, int SavedMatches90Days,
    IReadOnlyList<WeeklyAvailability> Weekly, IReadOnlyList<AvailabilityWindow> Dates, QuietSchedule Quiet, int HeldMessages,
    VoicePattern Voice, IReadOnlyList<VoiceWorkHours> WorkHours, VoiceSuggestion? Suggestion,
    ActivityTotal? Activity30Days, ActivityTotal? ActivityAll, LastVoice? LastVoice,
    long Coins, IReadOnlyList<CoinBet> OpenBets, IReadOnlyList<GroupRole> Groups, Newcomer? Newcomer, RegularMark? Regular,
    IReadOnlyList<InventoryScan> InventoryScans, bool InventoryShared, IReadOnlyList<PlaySession> RecentPlay, int PlayerGames, DateTimeOffset Now);

/// <param name="Role">organizer, member, invited or asked (a join request).</param>
public sealed record GroupRole(Guid Id, string Name, string Role, bool LiveShare, bool LiveNotify);

internal sealed class MemberDebugHandler(ISender sender, IAccountLinkStore accountLinks, IUserProfileStore profiles, IPlayerGameStore players,
    IRiotAccountStore riot, IGameStatsStore stats, IAvailabilityStore availability, IQuietStore quiet, IVoiceHabitStore voice,
    IActivityStore activity, ICoinStore coins, IGuildGroupStore groups, ILiveStore live, INewcomerStore newcomers, IMembershipStore membership,
    IInventoryStore inventory, IClock clock) : IQueryHandler<GetMemberDebugQuery, MemberDebug>
{
    public async Task<Result<MemberDebug>> Handle(GetMemberDebugQuery query, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        ulong user = query.UserId;
        var links = await accountLinks.LoadAsync(query.GuildId);
        ulong member = links.Member(user);
        var accounts = links.Accounts(user).Distinct().ToArray();
        var settings = (await sender.Send(new GetMemberSettingsQuery(query.GuildId, [user]), cancellationToken)).Value.Single();
        var steam = await players.ListSteamAsync(user);
        var cards = await stats.ListCachedAsync([user]);
        var minutes = await voice.MinutesAsync(query.GuildId, accounts, now - VoiceHabits.Window, cancellationToken);
        var lives = (await live.ListSharingAsync(user)).Where(item => item.GuildId == query.GuildId).ToDictionary(item => item.GroupId);
        var groupRoles = (await groups.ListAsync(query.GuildId)).Select(group =>
            {
                string? role = group.OrganizerId == user ? "organizer" : group.Members.Contains(user) ? "member"
                    : group.Invites.Contains(user) ? "invited" : group.JoinRequests?.Contains(user) == true ? "asked" : null;
                var choice = lives.GetValueOrDefault(group.Id);
                return role is null ? null : new GroupRole(group.Id, group.Name, role, choice?.Share ?? false, choice?.Notify ?? false);
            }).OfType<GroupRole>().OrderBy(group => group.Name, StringComparer.CurrentCultureIgnoreCase).ToArray();
        var steamIds = steam.Select(account => account.SteamId).ToArray();
        return new MemberDebug(user, member, accounts, await profiles.GetAsync(user), settings,
            steam, await riot.ListAsync(user), (await stats.ListSharingAsync([user])).Contains(user), cards,
            (await stats.ListMatchesAsync([user], now.AddDays(-90))).Count,
            await availability.ListWeeklyAsync(query.GuildId, member), await availability.ListAsync(query.GuildId, member),
            await quiet.GetAsync(user), await quiet.CountHeldAsync(user),
            VoiceHabits.Pattern(minutes, now), await voice.WorkHoursAsync(query.GuildId, user, cancellationToken),
            await voice.SuggestionAsync(query.GuildId, user, cancellationToken),
            (await activity.MembersAsync(query.GuildId, now.AddDays(-30), cancellationToken)).FirstOrDefault(item => item.Id == user),
            (await activity.MembersAsync(query.GuildId, null, cancellationToken)).FirstOrDefault(item => item.Id == user),
            (await activity.LastVoiceAsync(query.GuildId, cancellationToken)).GetValueOrDefault(user),
            await coins.BalanceAsync(query.GuildId, user, cancellationToken),
            (await coins.BetsAsync(query.GuildId, true, cancellationToken)).Where(bet => bet.UserId == user).ToArray(),
            groupRoles, await newcomers.GetAsync(query.GuildId, user, cancellationToken),
            (await membership.ListRegularsAsync(query.GuildId, cancellationToken)).FirstOrDefault(mark => mark.UserId == user),
            steamIds.Length == 0 ? [] : await inventory.ScansAsync(steamIds, cancellationToken),
            (await inventory.SharedAsync(cancellationToken)).Contains(user),
            (await live.ListSessionsAsync([user], now.AddDays(-7))).OrderByDescending(session => session.StartedAt).Take(10).ToArray(),
            (await players.ListAsync(user)).Count, now);
    }
}
