using HappyMix.Application.Activity;
using HappyMix.Application.Calendar;
using HappyMix.Application.Clips;
using HappyMix.Application.Coins;
using HappyMix.Application.Events;
using HappyMix.Application.Groups;
using HappyMix.Application.Guilds;
using HappyMix.Application.Home;
using HappyMix.Application.Live;
using HappyMix.Application.Looks;
using HappyMix.Application.News;
using HappyMix.Application.Places;
using HappyMix.Application.Streaks;
using HappyMix.Application.Plan;
using HappyMix.Application.Polls;
using HappyMix.Application.Quiet;
using HappyMix.Application.Roles;
using HappyMix.Application.Settings;
using HappyMix.Application.Soundpad;
using HappyMix.Application.Watch;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Bot.Services;

/// <summary>A part of the open pages that a command made old; without a server, in every server.</summary>
internal readonly record struct LiveTopic(ulong? GuildId, string Name, int AtMostEverySeconds = 0);

/// <summary>What each command changes for the others who have a page open. The site knows which pages a topic is for (live.ts).</summary>
internal static class LiveTopics
{
    public static LiveTopic[] Of(object request, Result response) => request switch
    {
        CreatePollCommand item => [new(item.Actor.GuildId, "polls")],
        CreateBuyVoteCommand item => [new(item.Actor.GuildId, "polls")],
        ClosePollCommand item => [new(item.Actor.GuildId, "polls")],
        VotePollCommand item => [new(item.Actor.GuildId, "polls", 2)],
        BoostPollVoteCommand item => [new(item.Actor.GuildId, "polls", 2)],
        CopyDiscordPollVoteCommand item => [new(item.GuildId, "polls", 2)],
        SyncDiscordPollVotesCommand item => [new(item.GuildId, "polls", 2)],

        CreateEventCommand item => [new(item.GuildId, "events")],
        RespondToEventCommand item => [new(item.GuildId, "events")],
        ConfirmEventCommand item => [new(item.GuildId, "events")],
        ConfirmEventSeriesCommand item => [new(item.GuildId, "events")],
        CancelEventCommand item => [new(item.GuildId, "events")],
        TransferEventCommand item => [new(item.GuildId, "events")],

        SaveMyWeekCommand item => [new(item.GuildId, "availability", 2)],
        SaveMyDayCommand item => [new(item.GuildId, "availability", 2)],
        SaveAvailabilityCommand item => [new(item.GuildId, "availability", 2)],
        RemoveAvailabilityCommand item => [new(item.GuildId, "availability", 2)],
        SetTodayAvailabilityCommand item => [new(item.GuildId, "availability", 2)],
        SetWeeklyAvailabilityCommand item => [new(item.GuildId, "availability", 2)],
        ClearWeeklyAvailabilityCommand item => [new(item.GuildId, "availability", 2)],
        SetDateAvailabilityCommand item => [new(item.GuildId, "availability", 2)],
        SetWeeklyDayCommand item => [new(item.GuildId, "availability", 2)],
        CopyWeeklyDayCommand item => [new(item.GuildId, "availability", 2)],
        CopyDateAvailabilityCommand item => [new(item.GuildId, "availability", 2)],
        ApplyVoiceSuggestionCommand item => [new(item.GuildId, "availability", 2)],
        AddQuietWeeklyCommand or AddQuietDatesCommand or RemoveQuietCommand or SetQuietDayCommand => [new(null, "availability", 2)],

        GroupCommand item => [new(item.Actor.GuildId, "groups", 1)],
        SetGroupTagsCommand item => [new(item.Actor.GuildId, "groups", 1)],
        SetLiveSharingCommand item => [new(item.Actor.GuildId, "groups", 1)],
        AddWatchItemCommand item => [new(item.Actor.GuildId, "groups", 1)],
        UpdateWatchItemCommand item => [new(item.Actor.GuildId, "groups", 1)],
        RemoveWatchItemCommand item => [new(item.Actor.GuildId, "groups", 1)],
        SetPlaySettingsCommand or HidePlayedGameCommand => [new(null, "playing", 2)],

        ApproveAccountLinkCommand item => [new(item.GuildId, "people", 1)],
        AdminLinkAccountsCommand item => [new(item.GuildId, "people", 1)],
        UnlinkAccountCommand item => [new(item.GuildId, "people", 1)],
        AddBackgroundCommand item => [new(item.GuildId, "backgrounds")],
        RenameBackgroundCommand item => [new(item.GuildId, "backgrounds")],
        RemoveBackgroundCommand item => [new(item.GuildId, "backgrounds"), new(item.GuildId, "people", 1)],
        SaveMemberCardCommand item => [new(item.GuildId, "people", 1)],
        RemoveMemberPictureCommand item => [new(item.GuildId, "people", 1)],
        SetRegularCommand item => [new(item.GuildId, "people", 1)],
        AwardWeeklyTitlesCommand item when response is Result<IReadOnlyList<Application.Abstractions.Activity.MemberTitle>> { Value.Count: > 0 } =>
            [new(item.GuildId, "people", 1), new(item.GuildId, "coins", 1)],

        PenalizeCommand item => [new(item.GuildId, "coins", 1)],
        RentRoleCommand item => [new(item.GuildId, "coins", 1)],
        StopRentalCommand item => [new(item.GuildId, "coins", 1)],
        SetShopRoleCommand item => [new(item.GuildId, "coins", 1)],
        PlaceBetCommand item => [new(item.GuildId, "coins", 1)],
        PayActivityCommand item when response is Result<int> { Value: > 0 } => [new(item.GuildId, "coins", 1)],
        AppealPenaltyCommand item => [new(item.GuildId, "coins", 1), new(item.GuildId, "polls")],
        SettleBetsCommand or PriceBetsCommand when response is Result<IReadOnlyList<Application.Abstractions.Coins.CoinBet>> { Value.Count: > 0 } => [new(null, "coins", 1)],

        RentLookCommand item => [new(item.GuildId, "looks")],
        ChangeLookCommand item => [new(item.GuildId, "looks")],
        TakeLookBackCommand item => [new(item.GuildId, "looks")],
        GiveLookCommand item => [new(item.GuildId, "looks")],
        SetLookPriceCommand item => [new(item.GuildId, "looks")],

        PlaySoundCommand item => [new(item.GuildId, "soundpad")],
        CallSoundpadBotCommand item => [new(item.GuildId, "soundpad")],
        SendSoundpadBotAwayCommand item => [new(item.GuildId, "soundpad")],
        RefundSoundCommand item => [new(item.GuildId, "soundpad")],
        AddSoundCommand item => [new(item.GuildId, "soundpad")],
        UpdateSoundCommand item => [new(item.GuildId, "soundpad")],
        DeleteSoundCommand item => [new(item.GuildId, "soundpad")],
        BanFromSoundpadCommand item => [new(item.GuildId, "soundpad")],
        UnbanFromSoundpadCommand item => [new(item.GuildId, "soundpad")],
        SaveServerSettingsCommand item => [new(item.GuildId, "soundpad"), new(item.GuildId, "coins", 1)],

        SaveOutplayedClipsCommand item when response is Result<int> { Value: > 0 } => [new(item.GuildId, "clips")],
        RemoveMessageClipsCommand item => [new(item.GuildId, "clips")],
        RemoveClipCommand item => [new(item.GuildId, "clips")],

        SaveCelebrationCommand item => [new(item.GuildId, "calendar", 1)],
        RemoveCelebrationCommand item => [new(item.GuildId, "calendar", 1)],
        ShowCelebrationCommand item => [new(item.GuildId, "calendar", 1)],
        SaveVacationCommand item => [new(item.GuildId, "calendar", 1)],
        RemoveVacationCommand item => [new(item.GuildId, "calendar", 1)],

        SaveStreakCommand item => [new(item.GuildId, "streaks")],
        RemoveStreakCommand item => [new(item.GuildId, "streaks")],
        MarkStreakCommand item => [new(item.GuildId, "streaks")],
        AddPlaceCommand item => [new(item.GuildId, "places", 1)],
        ChangePlaceCommand item => [new(item.GuildId, "places", 1)],
        RemovePlaceCommand item => [new(item.GuildId, "places", 1)],
        AddVisitCommand item => [new(item.GuildId, "places", 1)],
        ChangeVisitCommand item => [new(item.GuildId, "places", 1)],
        RemoveVisitCommand item => [new(item.GuildId, "places", 1)],
        LeaveVisitCommand item => [new(item.GuildId, "places", 1)],

        SaveRoleCommand item => [new(item.GuildId, "roles", 1)],
        ResetRoleCommand item => [new(item.GuildId, "roles", 1)],
        RaiseLabelCommand item => [new(item.GuildId, "roles", 1)],
        DeleteRoleCommand item => [new(item.GuildId, "roles", 1)],
        MergeRolesCommand item => [new(item.GuildId, "roles", 1)],
        SetRolePeopleCommand item => [new(item.GuildId, "roles", 1)],
        SetPersonRolesCommand item => [new(item.GuildId, "roles", 1)],
        SetPersonRightsCommand item => [new(item.GuildId, "roles", 1)],
        DismissRoleAdviceCommand item => [new(item.GuildId, "roles", 1)],
        SaveRolePresetCommand item => [new(item.GuildId, "roles", 1)],
        RemoveRolePresetCommand item => [new(item.GuildId, "roles", 1)],

        CreateGameNewsCommand item => [new(item.GuildId, "news")],
        DeleteGameNewsCommand item => [new(item.GuildId, "news")],
        SetGameNewsSourcesCommand item => [new(item.GuildId, "news")],
        _ => []
    };
}
