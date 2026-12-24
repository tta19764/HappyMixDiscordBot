using System.Globalization;
using Discord.Interactions;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Streaks;
using HappyMix.Application.Streaks;
using HappyMix.Bot.Services;
using MediatR;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Interactions;

/// <summary>The button under a streak's reminder, in a private message or a channel.</summary>
public sealed class StreakModule(ISender sender, IStreakStore store, IOptions<CommunityDefaults> community, IOptions<HappyMix.Infrastructure.PandaScore.PandaScoreOptions> options) : InteractionModuleBase<SocketInteractionContext>
{
    [ComponentInteraction("streak:done:*:*", ignoreGroupNames: true)]
    public async Task DoneAsync(string id, string dayText)
    {
        string language = community.Value.LanguageCode;
        if (!Guid.TryParseExact(id, "N", out var streakId) || !DateOnly.TryParseExact(dayText, "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day)
            || await store.FindAsync(streakId) is not { } streak)
        {
            await RespondAsync(NotificationText.Get(language, "Streaks_Gone"), ephemeral: true);
            return;
        }
        if (streak.UserId != Context.User.Id)
        {
            await RespondAsync(NotificationText.Get(language, "Streaks_NotYours"), ephemeral: true);
            return;
        }
        // The command also turns the reminder into "done".
        await DeferAsync();
        var marked = await sender.Send(new MarkStreakCommand(null, Context.User.Id, streakId, day, true, options.Value.TimeZoneId));
        if (marked.IsFailure)
            await FollowupAsync(NotificationText.Get(language, marked.Error.Description), ephemeral: true);
    }
}
