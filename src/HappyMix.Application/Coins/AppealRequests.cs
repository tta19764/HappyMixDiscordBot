using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Polls;
using HappyMix.Application.Guilds;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Coins;

/// <summary>
/// Penalty appeals. A member who got a penalty may appeal it once, within the server's appeal days; the server's
/// administrators (but not the member and not whoever gave the penalty) vote "fair" or "wrong" for up to
/// the server's vote hours, or until all of them voted. Wrong: the member gets the coins back and whoever gave the penalty
/// loses the same amount. Fair: the member loses the same amount again for a groundless appeal. A split vote changes nothing.
/// </summary>
public static class AppealRules
{
    public const int MaxDays = 60, MaxVoteHours = 168;
    public const int Fair = 0;
    public const int Wrong = 1;

    public static AppealOutcome Decide(Poll poll) => poll.Count(Wrong) > poll.Count(Fair) ? AppealOutcome.Overturned
        : poll.Count(Fair) > poll.Count(Wrong) ? AppealOutcome.Upheld : AppealOutcome.Split;

    /// <summary>Decided when voting ended or every administrator who may vote has voted.</summary>
    public static bool Ready(Poll poll, DateTimeOffset now) =>
        poll.IsClosed(now) || poll.Audience.All(admin => poll.Votes.Any(vote => vote.UserId == admin));

    /// <summary>Whether a history entry is a penalty the member may still appeal.</summary>
    public static bool CanAppeal(CoinEntry entry, ulong userId, int days, DateTimeOffset now) =>
        entry.Kind == "penalty" && entry.UserId == userId && entry.By is not null && entry.Amount < 0 && now - entry.At <= TimeSpan.FromDays(days);
}

/// <summary>
/// Appeals penalty <paramref name="EntryId"/>. <paramref name="Admins"/> are the server's administrators' accounts; the
/// question and answers come in the server's language.
/// </summary>
public sealed record AppealPenaltyCommand(ulong GuildId, ulong UserId, long EntryId, IReadOnlyList<ulong> Admins, string Question,
    string FairLabel, string WrongLabel, ulong? ChannelId = null) : ICommand<CoinAppeal>;

/// <summary>What deciding an appeal did: who lost coins (if anyone) and how many.</summary>
public sealed record AppealResult(CoinAppeal Appeal, AppealOutcome Outcome, int Fair, int Wrong, ulong? Penalized, long Taken);

/// <summary>
/// Decides appeals whose vote is over. The new penalties get the notes <paramref name="UpheldNote"/> (for the member) or
/// <paramref name="OverturnedNote"/> (for whoever gave the penalty), with {0} for the original reason.
/// </summary>
public sealed record ResolveAppealsCommand(string UpheldNote, string OverturnedNote) : ICommand<IReadOnlyList<AppealResult>>;

internal sealed class AppealHandlers(ICoinStore store, IPollStore polls, IAccountLinkStore accountLinks, IClock clock) :
    ICommandHandler<AppealPenaltyCommand, CoinAppeal>, ICommandHandler<ResolveAppealsCommand, IReadOnlyList<AppealResult>>
{
    private static Result<CoinAppeal> Fail(string key) => Result.Failure<CoinAppeal>(new ErrorDescriptor("Coins.Appeal", key));

    public async Task<Result<CoinAppeal>> Handle(AppealPenaltyCommand command, CancellationToken cancellationToken)
    {
        var settings = await store.GetSettingsAsync(command.GuildId, cancellationToken);
        if (!settings.Enabled)
            return Fail("Coins_Off");
        var now = clock.UtcNow;
        if (await store.EntryAsync(command.GuildId, command.EntryId, cancellationToken) is not { } entry || !AppealRules.CanAppeal(entry, command.UserId, settings.AppealDays, now))
            return Fail("Coins_AppealNotAllowed");
        if ((await store.AppealsAsync(command.GuildId, cancellationToken)).Any(appeal => appeal.EntryId == entry.Id))
            return Fail("Coins_AppealTwice");
        // Votes are counted per member (linked accounts are one); neither side of the penalty may vote.
        var links = await accountLinks.LoadAsync(command.GuildId);
        ulong member = links.Member(command.UserId), giver = links.Member(entry.By!.Value);
        var voters = command.Admins.Select(links.Member).Distinct().Where(admin => admin != member && admin != giver).ToArray();
        if (voters.Length == 0)
            return Fail("Coins_AppealNoAdmins");

        var poll = new Poll(Guid.NewGuid(), command.GuildId, null, member, command.Question, false, false, now, now.AddHours(settings.AppealVoteHours), null,
            [new PollOption(AppealRules.Fair, command.FairLabel, "custom", null), new PollOption(AppealRules.Wrong, command.WrongLabel, "custom", null)],
            voters, [])
        {
            Purpose = PollPurpose.Appeal,
            ChannelId = command.ChannelId
        };
        var appeal = new CoinAppeal(0, command.GuildId, entry.Id, command.UserId, entry.By.Value, -entry.Amount, entry.Note ?? "", poll.Id, now);
        if (await store.AddAppealAsync(appeal, cancellationToken) is not { } id)
            return Fail("Coins_AppealTwice");
        await polls.CreateAsync(poll);
        return appeal with { Id = id };
    }

    public async Task<Result<IReadOnlyList<AppealResult>>> Handle(ResolveAppealsCommand command, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var results = new List<AppealResult>();
        foreach (var appeal in await store.AppealsAsync(null, cancellationToken))
        {
            if (await polls.GetAsync(appeal.GuildId, appeal.PollId) is not { } poll || !AppealRules.Ready(poll, now))
                continue;
            var outcome = AppealRules.Decide(poll);
            ulong? penalized = null;
            long taken = 0;
            if (outcome == AppealOutcome.Overturned)
            {
                await store.AddAsync(appeal.GuildId, appeal.UserId, appeal.Amount, "appeal-refund", appeal.Reason, null, now, true, cancellationToken);
                penalized = appeal.By;
                (taken, _) = await store.TakeUpToAsync(appeal.GuildId, appeal.By, appeal.Amount, "penalty",
                    string.Format(System.Globalization.CultureInfo.InvariantCulture, command.OverturnedNote, appeal.Reason), null, now, cancellationToken);
            }
            else if (outcome == AppealOutcome.Upheld)
            {
                penalized = appeal.UserId;
                (taken, _) = await store.TakeUpToAsync(appeal.GuildId, appeal.UserId, appeal.Amount, "penalty",
                    string.Format(System.Globalization.CultureInfo.InvariantCulture, command.UpheldNote, appeal.Reason), null, now, cancellationToken);
            }
            await store.ResolveAppealAsync(appeal.Id, outcome, now, cancellationToken);
            await polls.CloseAsync(poll.Id, now);
            results.Add(new AppealResult(appeal with { ResolvedAt = now, Outcome = outcome }, outcome, poll.Count(AppealRules.Fair),
                poll.Count(AppealRules.Wrong), penalized, taken));
        }
        return results;
    }
}
