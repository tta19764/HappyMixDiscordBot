using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Stats;

/// <summary>
/// Saves the FACEIT matches of people who share their stats, for the seasons: new ones first, then older ones from the
/// newest back to season 1. One call reads up to a hundred matches, and none is read twice. Returns the calls made.
/// </summary>
/// <param name="Calls">At most this many calls; the rest waits for the next run.</param>
/// <param name="UserId">Only this person's accounts ("Refresh me").</param>
public sealed record ReadFaceitMatchesCommand(int Calls = 20, ulong? UserId = null) : ICommand<int>;

internal sealed class FaceitMatchHandlers(IGameStatsStore store, IGameStatsDirectory directory, IPlayerGameStore players, IClock clock) : ICommandHandler<ReadFaceitMatchesCommand, int>
{
    /// <summary>FACEIT's match count tells whether there is something new; it is asked once a day anyway.</summary>
    private static readonly TimeSpan CheckAgain = TimeSpan.FromDays(1);

    private sealed record Account(ulong UserId, string SteamId, Cs2Profile Card, FaceitReading? Reading);

    public async Task<Result<int>> Handle(ReadFaceitMatchesCommand command, CancellationToken cancellationToken)
    {
        if (!directory.Cs2Enabled)
            return 0;
        IReadOnlyList<ulong> sharers = command.UserId is { } only ? [.. await store.ListSharingAsync([only])] : await store.ListAllSharingAsync();
        var readings = (await store.ListFaceitReadingsAsync(sharers)).ToDictionary(reading => (reading.UserId, reading.SteamId));
        var cards = (await store.ListCachedAsync(sharers)).Where(card => card is { Game: StatsGame.Cs2, SteamId: not null }).ToLookup(card => card.UserId);
        var accounts = new List<Account>();
        foreach (ulong user in sharers)
            foreach (var account in (await players.ListSteamAsync(user)).Where(account => account.ShowStats))
                if (GameStats.Read<Cs2Profile>(cards[user].FirstOrDefault(card => card.SteamId == account.SteamId)) is { FaceitId.Length: > 0, Matches: > 0 } card)
                    accounts.Add(new Account(user, account.SteamId, card, readings.GetValueOrDefault((user, account.SteamId))));

        int calls = 0;
        // Everyone's new matches come before anyone's old ones.
        for (int index = 0; index < accounts.Count; index++)
        {
            var account = accounts[index];
            var reading = account.Reading;
            if (reading is not null && reading.FaceitId != account.Card.FaceitId)
            {
                // The Steam account has another FACEIT account now.
                await store.RemoveFaceitMatchesAsync(account.UserId, account.SteamId);
                reading = null;
            }
            if (reading is not null && reading.Total == account.Card.Matches && clock.UtcNow - reading.CheckedAt < CheckAgain)
                continue;
            DateTimeOffset? to = null, newest = reading?.NewestAt, oldest = reading?.OldestAt;
            bool whole = reading?.Whole ?? false;
            while (true)
            {
                if (calls >= command.Calls)
                    return calls;
                calls++;
                if (await PageAsync(account, reading?.NewestAt, to, cancellationToken) is not { } page)
                    return calls;
                newest = Later(newest, page.NewestAt);
                oldest = Earlier(oldest, page.OldestAt);
                whole = whole || reading is null && !page.Full;
                // The first time one page is enough: older ones take their turn below. Later every page up to the known match is read.
                if (reading?.NewestAt is null || !page.Full || page.OldestAt is null || page.OldestAt == to)
                    break;
                to = page.OldestAt;
            }
            reading = new FaceitReading(account.UserId, account.SteamId, account.Card.FaceitId, clock.UtcNow, account.Card.Matches, newest, oldest, whole);
            await store.SaveFaceitReadingAsync(reading);
            accounts[index] = account with { Reading = reading };
        }

        // Older matches, one page per person at a time, so nobody waits for someone with thousands.
        while (accounts.Exists(account => account.Reading is { Whole: false }))
            for (int index = 0; index < accounts.Count; index++)
            {
                if (accounts[index].Reading is not { Whole: false } reading)
                    continue;
                if (calls >= command.Calls)
                    return calls;
                calls++;
                if (await PageAsync(accounts[index], null, reading.OldestAt, cancellationToken) is not { } page)
                    return calls;
                var oldest = Earlier(reading.OldestAt, page.OldestAt);
                reading = reading with { OldestAt = oldest, Whole = !page.Full || oldest == reading.OldestAt || oldest <= FaceitSeasons.All[0].StartsAt };
                await store.SaveFaceitReadingAsync(reading);
                accounts[index] = accounts[index] with { Reading = reading };
            }
        return calls;
    }

    /// <summary>Reads and saves one page; null when FACEIT doesn't answer, so the rest waits for the next run.</summary>
    private async Task<FaceitMatchPage?> PageAsync(Account account, DateTimeOffset? from, DateTimeOffset? to, CancellationToken cancellationToken)
    {
        var answer = await directory.GetFaceitMatchesAsync(account.UserId, account.SteamId, account.Card.FaceitId, from, to, cancellationToken);
        if (answer is not { Status: StatsStatus.Ok, Profile: { } page })
            return null;
        await store.SaveFaceitMatchesAsync(page.Matches);
        return page;
    }

    private static DateTimeOffset? Later(DateTimeOffset? one, DateTimeOffset? other) => one is null || other > one ? other : one;
    private static DateTimeOffset? Earlier(DateTimeOffset? one, DateTimeOffset? other) => one is null || other < one ? other : one;
}
