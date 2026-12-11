using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Activity;

/// <summary>Where a member stands on a server: a regular (marked by an administrator), a member, or temporary.</summary>
public enum MemberTier
{
    Regular,
    Member,
    Temporary
}

/// <summary>A server's regulars, its temporary members, and how regulars are treated.</summary>
public sealed record Membership(MembershipSettings Settings, IReadOnlyDictionary<ulong, RegularMark> Regulars, IReadOnlySet<ulong> Temporary)
{
    public static Membership Empty(ulong guildId) => new(new MembershipSettings(guildId), new Dictionary<ulong, RegularMark>(), new HashSet<ulong>());

    public bool IsRegular(ulong userId) => Regulars.ContainsKey(userId);

    public MemberTier Tier(ulong userId) => IsRegular(userId) ? MemberTier.Regular : Temporary.Contains(userId) ? MemberTier.Temporary : MemberTier.Member;

    /// <summary>0 for regulars when the server puts them first, else 1: a sort key for lists not ordered by a stat.</summary>
    public int Rank(ulong userId) => Settings.RegularsFirst && IsRegular(userId) ? 0 : 1;

    /// <summary>The list with regulars first when the server wants that, otherwise as it was (a stable sort).</summary>
    public IEnumerable<T> Order<T>(IEnumerable<T> items, Func<T, ulong> userId) =>
        Settings.RegularsFirst ? items.OrderBy(item => Rank(userId(item))) : items;
}

public sealed record GetMembershipQuery(ulong GuildId) : IQuery<Membership>;

/// <summary>Marks a member as a regular or not. False when nothing changed (or a temporary member).</summary>
public sealed record SetRegularCommand(ulong GuildId, ulong UserId, bool Regular, ulong By) : ICommand<bool>;

public sealed record SaveMembershipSettingsCommand(ulong GuildId, bool LeaderboardRegularsOnly, bool RegularsFirst) : ICommand<MembershipSettings>;

internal sealed class MembershipHandlers(IMembershipStore store, INewcomerStore newcomers, IClock clock)
    : IQueryHandler<GetMembershipQuery, Membership>, ICommandHandler<SetRegularCommand, bool>,
      ICommandHandler<SaveMembershipSettingsCommand, MembershipSettings>
{
    public async Task<Result<Membership>> Handle(GetMembershipQuery query, CancellationToken cancellationToken) =>
        Result.Success(await LoadAsync(store, newcomers, query.GuildId, cancellationToken));

    public async Task<Result<bool>> Handle(SetRegularCommand command, CancellationToken cancellationToken)
    {
        if (command.Regular && (await newcomers.GetAsync(command.GuildId, command.UserId, cancellationToken))?.Status == NewcomerStatus.Temporary)
            return Result.Success(false);
        return Result.Success(await store.SetRegularAsync(command.GuildId, command.UserId, command.Regular, command.By, clock.UtcNow, cancellationToken));
    }

    public async Task<Result<MembershipSettings>> Handle(SaveMembershipSettingsCommand command, CancellationToken cancellationToken)
    {
        var settings = new MembershipSettings(command.GuildId, command.LeaderboardRegularsOnly, command.RegularsFirst);
        await store.SaveSettingsAsync(settings, cancellationToken);
        return Result.Success(settings);
    }

    internal static async Task<Membership> LoadAsync(IMembershipStore store, INewcomerStore newcomers, ulong guildId, CancellationToken cancellationToken) =>
        new(await store.GetSettingsAsync(guildId, cancellationToken),
            (await store.ListRegularsAsync(guildId, cancellationToken)).ToDictionary(mark => mark.UserId),
            (await newcomers.ListAsync(guildId, cancellationToken)).Where(newcomer => newcomer.Status == NewcomerStatus.Temporary)
                .Select(newcomer => newcomer.UserId).ToHashSet());
}
