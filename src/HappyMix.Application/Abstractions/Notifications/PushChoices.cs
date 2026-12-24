namespace HappyMix.Application.Abstractions.Notifications;

/// <summary>What people choose between in the app; each is an Android category too (src/HappyMix.Mobile/src/push.ts).</summary>
public enum PushKind { Events, Votes, Groups, Coins, Clips, Birthdays, Matches, Parcels, Admin, Other }

/// <summary>What a person wants on their phones.</summary>
/// <param name="Repeats">Also what the bot already wrote to them in Discord.</param>
public sealed record PushChoices(IReadOnlyList<PushKind> Kinds, bool Repeats)
{
    /// <summary>What only the dashboard tells: matches are posted in a Discord channel, and Nova Poshta's own app tells about parcels.</summary>
    public static PushChoices Default { get; } = new(Enum.GetValues<PushKind>().Except([PushKind.Matches, PushKind.Parcels]).ToArray(), false);

    /// <summary>Whether a notice goes to the person's phones. A streak's reminder always does: they chose the phone for that very streak.</summary>
    public bool Wants(string notice) => notice == StreakReminder || Kinds.Contains(KindOf(notice));

    public const string StreakReminder = "StreakReminder";

    /// <summary>Where a notice belongs. A stopped key is HappyMix's own news, not a parcel's.</summary>
    public static PushKind KindOf(string notice)
    {
        ArgumentNullException.ThrowIfNull(notice);
        bool Is(string start) => notice.StartsWith(start, StringComparison.Ordinal);
        return Is("Event") || notice == StreakReminder ? PushKind.Events
            : Is("Poll") || notice == "AppealVote" ? PushKind.Votes
            : Is("Group") || notice == "EpisodeOut" ? PushKind.Groups
            : Is("Bet") || Is("Rent") || Is("Look") || Is("Title") || Is("Appeal") ? PushKind.Coins
            : Is("Clip") ? PushKind.Clips
            : Is("Birthday") ? PushKind.Birthdays
            : Is("Match") ? PushKind.Matches
            : Is("Parcel") && notice != "ParcelKeyStopped" ? PushKind.Parcels
            : Is("Newcomer") || notice == "PostFailed" ? PushKind.Admin
            : PushKind.Other;
    }
}
