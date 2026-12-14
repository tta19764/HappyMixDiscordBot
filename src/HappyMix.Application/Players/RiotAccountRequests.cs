using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Players;

/// <summary>
/// Links a Riot account by its Riot ID (<c>name#tag</c>) on a League of Legends server. Riot checks that the account
/// exists; the first account is the main one. When the person shares stats, its card is fetched straight away.
/// </summary>
public sealed record LinkRiotCommand(ulong UserId, string RiotId, string Region, ulong? GuildId = null) : ICommand<RiotAccount>;

/// <summary>Removes one Riot account and its card.</summary>
public sealed record UnlinkRiotCommand(ulong UserId, string Puuid) : ICommand;

public sealed record SetMainRiotCommand(ulong UserId, string Puuid) : ICommand;

/// <summary>Shows or hides one Riot account's stats in the person's groups.</summary>
public sealed record SetRiotStatsCommand(ulong UserId, string Puuid, bool Show, ulong? GuildId = null) : ICommand;

internal sealed class RiotAccountHandlers(IRiotAccountStore store, IRiotDirectory riot, IGameStatsStore stats, IClock clock, ISender sender)
    : ICommandHandler<LinkRiotCommand, RiotAccount>, ICommandHandler<UnlinkRiotCommand>, ICommandHandler<SetMainRiotCommand>,
      ICommandHandler<SetRiotStatsCommand>
{
    private static ErrorDescriptor Error(string code, string text) => new("Players." + code, text);
    private static readonly ErrorDescriptor NotLinked = Error("RiotNotLinked", "That Riot account isn’t linked to you.");

    public async Task<Result<RiotAccount>> Handle(LinkRiotCommand command, CancellationToken cancellationToken)
    {
        if (LolStats.ParseRiotId(command.RiotId) is not var (name, tag))
            return Result.Failure<RiotAccount>(Error("RiotIdInput", "Type your Riot ID as name#tag, like Faker#KR1."));
        if (LolStats.Region(command.Region) is not { } region)
            return Result.Failure<RiotAccount>(Error("RiotRegion", "Pick your League of Legends server."));
        if (!riot.Enabled)
            return Result.Failure<RiotAccount>(Error("RiotOff", "Riot accounts can’t be linked yet: the bot has no Riot API key."));
        var accounts = await store.ListAsync(command.UserId);
        if (accounts.Count >= LolStats.MaxAccounts)
            return Result.Failure<RiotAccount>(Error("RiotTooMany", "You can link up to 5 Riot accounts. Remove one first."));

        var found = await riot.FindAsync(name, tag, region.Code, cancellationToken);
        if (found.Profile is not { } identity)
            return Result.Failure<RiotAccount>(found.Status == StatsStatus.Error
                ? Error("RiotUnavailable", "Riot didn’t answer. Try again in a minute.")
                : Error("RiotNotFound", "No Riot account has that Riot ID. Check the name and the tag after #."));
        if (await store.FindOwnerAsync(identity.Puuid) is { } owner)
            return owner.UserId == command.UserId
                ? Result.Failure<RiotAccount>(Error("RiotAlreadyYours", "That Riot account is already linked."))
                : Result.Failure<RiotAccount>(Error("RiotTaken", "Someone else has linked that Riot account."));

        var account = new RiotAccount(command.UserId, identity.Puuid, identity.GameName, identity.TagLine, region.Code, clock.UtcNow)
        {
            IsMain = accounts.Count == 0
        };
        await store.SaveAsync(account);
        if ((await stats.ListSharingAsync([command.UserId])).Contains(command.UserId))
            await sender.Send(new FetchLolStatsCommand(command.UserId, account.Puuid, command.GuildId), cancellationToken);
        return account;
    }

    public async Task<Result> Handle(UnlinkRiotCommand command, CancellationToken cancellationToken)
    {
        if ((await store.ListAsync(command.UserId)).All(account => account.Puuid != command.Puuid))
            return Result.Failure(NotLinked);
        await store.RemoveAsync(command.UserId, command.Puuid);
        await stats.RemoveCachedAsync(command.UserId, command.Puuid);
        return Result.Success();
    }

    public async Task<Result> Handle(SetMainRiotCommand command, CancellationToken cancellationToken)
    {
        if ((await store.ListAsync(command.UserId)).All(account => account.Puuid != command.Puuid))
            return Result.Failure(NotLinked);
        await store.SetMainAsync(command.UserId, command.Puuid);
        return Result.Success();
    }

    public async Task<Result> Handle(SetRiotStatsCommand command, CancellationToken cancellationToken)
    {
        if ((await store.ListAsync(command.UserId)).FirstOrDefault(account => account.Puuid == command.Puuid) is not { } account)
            return Result.Failure(NotLinked);
        if (account.ShowStats == command.Show)
            return Result.Success();
        await store.SaveAsync(account with { ShowStats = command.Show });
        if (!command.Show)
            await stats.RemoveCachedAsync(command.UserId, command.Puuid);
        else if ((await stats.ListSharingAsync([command.UserId])).Contains(command.UserId))
            await sender.Send(new FetchLolStatsCommand(command.UserId, command.Puuid, command.GuildId), cancellationToken);
        return Result.Success();
    }
}
