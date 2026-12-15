using HappyMix.Application.Activity;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>The voice heat map: one member's page, the suggestion card's answers and "I work in voice" hours.</summary>
public sealed partial class DashboardController
{
    /// <summary>
    /// Someone's heat map: the member and administrators always, everyone else once the pattern is consistent.
    /// </summary>
    [HttpGet("/availability/{guildId}/voice/{memberId}")]
    public async Task<IActionResult> VoiceHabits(ulong guildId, ulong memberId)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var cancel = HttpContext.RequestAborted;
        var zone = await GetGuildZoneAsync(guildId, cancel);
        var result = await sender.Send(new GetVoiceHabitsQuery(guildId, member.Id, member.GuildPermissions.Administrator, memberId, zone.Id), cancel);
        if (result.IsFailure)
            return NotFound();
        var (profiles, _) = await memberDirectory.GetMembersAsync(guildId, cancel);
        string name = profiles.TryGetValue(result.Value.MemberId, out var profile) ? profile.DisplayName : memberId.ToString(Culture);
        return View("VoiceHabits", new VoiceHabitsSection(guildId, GuildName(guildId), result.Value, name,
            member.GuildPermissions.Administrator));
    }

    [HttpPost("/availability/{guildId}/voice/apply")]
    public async Task<IActionResult> ApplyVoiceSuggestion(ulong guildId)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var zone = await GetGuildZoneAsync(guildId, HttpContext.RequestAborted);
        var result = await sender.Send(new ApplyVoiceSuggestionCommand(guildId, member.Id, zone.Id), HttpContext.RequestAborted);
        return VoiceDone(guildId, result.IsSuccess ? text["Voice_Applied"].Value : text["That_didn_t_work"].Value,
            result.IsFailure ? text.Message(result.Error.Description).Value : null, result.IsFailure);
    }

    [HttpPost("/availability/{guildId}/voice/dismiss")]
    public async Task<IActionResult> DismissVoiceSuggestion(ulong guildId)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        await sender.Send(new DismissVoiceSuggestionCommand(guildId, member.Id), HttpContext.RequestAborted);
        return VoiceDone(guildId, text["Voice_Dismissed"].Value, null, false);
    }

    [HttpPost("/availability/{guildId}/voice/work")]
    public async Task<IActionResult> AddVoiceWorkHours(ulong guildId, int[]? days, string? start, string? end, [FromServices] VoiceHabitTracker tracker)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var zone = await GetGuildZoneAsync(guildId, HttpContext.RequestAborted);
        var picked = (days ?? []).Where(day => day is >= 0 and <= 6).Select(day => (DayOfWeek)day).ToArray();
        var result = await sender.Send(new AddVoiceWorkHoursCommand(guildId, member.Id, picked, start ?? "", end ?? "", zone.Id), HttpContext.RequestAborted);
        tracker.WorkHoursChanged();
        return VoiceDone(guildId, result.IsSuccess ? text["Voice_WorkSaved"].Value : text["That_didn_t_work"].Value,
            result.IsFailure ? text.Message(result.Error.Description).Value : null, result.IsFailure);
    }

    [HttpPost("/availability/{guildId}/voice/work/remove")]
    public async Task<IActionResult> RemoveVoiceWorkHours(ulong guildId, Guid id, [FromServices] VoiceHabitTracker tracker)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        await sender.Send(new RemoveVoiceWorkHoursCommand(guildId, member.Id, id), HttpContext.RequestAborted);
        tracker.WorkHoursChanged();
        return VoiceDone(guildId, text["Voice_WorkRemoved"].Value, null, false);
    }

    private RedirectResult VoiceDone(ulong guildId, string title, string? body, bool failed)
    {
        TempData["MessageTitle"] = title;
        TempData["Message"] = body;
        TempData["MessageKind"] = failed ? "error" : "success";
        return Redirect($"/availability/{guildId}?view=weekly#voice");
    }
}
