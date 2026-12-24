using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Streaks;
using HappyMix.Application.Streaks;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="CanMark">Today and yesterday can be marked, from the day the streak was added.</param>
public sealed record StreakDay(DateOnly Day, bool Done, bool CanMark);

/// <param name="Days">Days in a row; today counts once it is done.</param>
/// <param name="FirstAt">Minutes after midnight of a day's first reminder, in the server's time zone.</param>
/// <param name="Every">Minutes between the reminders after it; 0 for only one a day.</param>
/// <param name="ChannelName">Null when HappyMix or the member can't write there any more; a private message comes instead.</param>
/// <param name="Week">The last seven days, today last.</param>
public sealed record StreakCard(Guid Id, string Name, int Days, bool DoneToday, int FirstAt, int Every, StreakTarget Target, ulong? ChannelId, string? ChannelName, bool Enabled,
    IReadOnlyList<StreakDay> Week);

/// <param name="Channels">Where both the member and HappyMix can write.</param>
/// <param name="Intervals">The choices for <see cref="StreakCard.Every"/>.</param>
/// <param name="Most">How many streaks one member can have.</param>
public sealed record StreaksPage(DateOnly Today, IReadOnlyList<StreakCard> Streaks, IReadOnlyList<TextChannel> Channels, IReadOnlyList<int> Intervals, int Most);

/// <param name="Days">Days in a row until yesterday.</param>
public sealed record StreakInput([Required, StringLength(60)] string Name, [Range(0, 1439)] int FirstAt, int Every, StreakTarget Target, ulong? ChannelId, bool Enabled,
    [Range(0, StreakRules.MostDays)] int Days);

/// <summary>One's own streaks: things to do every day, such as TikTok's, with reminders until the member says it is done. Nobody else sees them here.</summary>
[Route("api/v1/servers/{guildId}/streaks")]
[ServerMember]
[Tags("Streaks")]
public sealed class StreaksController(ISender sender, IDashboardDiscord discord) : ApiController
{
    [HttpGet(Name = "getStreaks")]
    public async Task<ActionResult<StreaksPage>> Get(ulong guildId, CancellationToken cancellationToken)
    {
        var mine = (await sender.Send(new GetStreaksQuery(guildId, UserId, Host.DefaultTimeZone), cancellationToken)).Value;
        var channels = await discord.ClipPostChannelsAsync(guildId, UserId, cancellationToken);
        return new StreaksPage(mine.Today, mine.Streaks.Select(item => new StreakCard(item.Streak.Id, item.Streak.Name, item.Days, item.Done.Contains(mine.Today), item.Streak.FirstAt,
            item.Streak.Every, item.Streak.Target, item.Streak.ChannelId, channels.FirstOrDefault(channel => channel.Id == item.Streak.ChannelId)?.Name, item.Streak.Enabled,
            Enumerable.Range(-6, 7).Select(back => mine.Today.AddDays(back)).Select(day => new StreakDay(day, item.Done.Contains(day),
                day >= mine.Today.AddDays(-1) && day >= item.Streak.StartDay)).ToArray())).ToArray(), channels, StreakRules.Intervals, StreakRules.Most);
    }

    [HttpPost(Name = "addStreak")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public Task<IActionResult> Add(ulong guildId, StreakInput input, CancellationToken cancellationToken) => SaveAsync(guildId, null, input, cancellationToken);

    [HttpPut("{id:guid}", Name = "saveStreak")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public Task<IActionResult> Change(ulong guildId, Guid id, StreakInput input, CancellationToken cancellationToken) => SaveAsync(guildId, id, input, cancellationToken);

    [HttpDelete("{id:guid}", Name = "removeStreak")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Remove(ulong guildId, Guid id, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RemoveStreakCommand(guildId, UserId, id), cancellationToken));

    /// <summary>Marks today or yesterday as done, which stops the day's reminders.</summary>
    [HttpPut("{id:guid}/days/{day}", Name = "markStreakDay")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public Task<IActionResult> Mark(ulong guildId, Guid id, DateOnly day, CancellationToken cancellationToken) => MarkAsync(guildId, id, day, true, cancellationToken);

    [HttpDelete("{id:guid}/days/{day}", Name = "unmarkStreakDay")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public Task<IActionResult> Unmark(ulong guildId, Guid id, DateOnly day, CancellationToken cancellationToken) => MarkAsync(guildId, id, day, false, cancellationToken);

    private async Task<IActionResult> SaveAsync(ulong guildId, Guid? id, StreakInput input, CancellationToken cancellationToken)
    {
        // Nobody is reminded where they couldn't write themselves.
        if (input.Target == StreakTarget.Channel && (await discord.ClipPostChannelsAsync(guildId, UserId, cancellationToken)).All(channel => channel.Id != input.ChannelId))
            return Refused(new ErrorDescriptor("Streaks.Channel", "Streaks_NoChannel"));
        return Done(await sender.Send(new SaveStreakCommand(guildId, UserId, id, new StreakDetails(input.Name, input.FirstAt, input.Every, input.Target, input.ChannelId, input.Enabled, input.Days),
            Host.DefaultTimeZone), cancellationToken));
    }

    private async Task<IActionResult> MarkAsync(ulong guildId, Guid id, DateOnly day, bool done, CancellationToken cancellationToken) =>
        Done(await sender.Send(new MarkStreakCommand(guildId, UserId, id, day, done, Host.DefaultTimeZone), cancellationToken));

    private IActionResult Done(Result result) => result.IsFailure ? Refused(result.Error) : NoContent();
}
