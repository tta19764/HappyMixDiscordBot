using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Application.Soundpad;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>The Soundpad page: call the bot into your voice channel and play the server's sounds for coins.</summary>
public sealed record SoundpadPage(ulong GuildId, string GuildName, bool IsAdmin, SoundpadOverview Data, MemberNames Names, string? MemberChannelName,
    BannerModel? Banner, ulong Me);

/// <summary>Settings → Soundpad: every choice, the sounds, who may not use it, the voice test and what was played.</summary>
public sealed record SoundpadSettingsPage(ulong GuildId, string GuildName, SoundpadAdmin Data, MemberNames Names, IReadOnlyList<MemberProfile> People,
    IReadOnlyList<VoiceCheck>? Test, BannerModel? Banner, IReadOnlyList<ServerEmote> Emotes);

public sealed partial class DashboardController
{
    [HttpGet("/soundpad/{guildId}")]
    public async Task<IActionResult> Soundpad(ulong guildId)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        var data = (await sender.Send(new GetSoundpadQuery(guildId, member.Id), cancel)).Value;
        var (profiles, available) = await memberDirectory.GetMembersAsync(guildId, cancel);
        ViewData["NavGuildName"] = GuildName(guildId);
        string? channel = data.MemberChannel is { } id ? discord.GetGuild(guildId)?.GetVoiceChannel(id)?.Name : null;
        return View("Soundpad", new SoundpadPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, data,
            new MemberNames(profiles, available), channel, SoundpadBanner(), member.Id));
    }

    [HttpPost("/soundpad/{guildId}/play/{soundId:guid}")]
    public async Task<IActionResult> PlaySound(ulong guildId, Guid soundId)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var played = await sender.Send(new PlaySoundCommand(guildId, member.Id, soundId, member.GuildPermissions.Administrator), HttpContext.RequestAborted);
        return played.IsSuccess
            ? SoundpadBack($"/soundpad/{guildId}", "success", text["Soundpad_Queued"].Value)
            : SoundpadBack($"/soundpad/{guildId}", "error", text.Message(played.Error.Description).Value);
    }

    [HttpPost("/soundpad/{guildId}/call")]
    public async Task<IActionResult> CallSoundpadBot(ulong guildId)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var called = await sender.Send(new CallSoundpadBotCommand(guildId, member.Id, member.GuildPermissions.Administrator), HttpContext.RequestAborted);
        return called.IsSuccess
            ? SoundpadBack($"/soundpad/{guildId}", "success", text["Soundpad_Joined", called.Value].Value)
            : SoundpadBack($"/soundpad/{guildId}", "error", text.Message(called.Error.Description).Value);
    }

    [HttpPost("/soundpad/{guildId}/leave")]
    public async Task<IActionResult> SendSoundpadBotAway(ulong guildId, string? back)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        string to = back == "settings" && member.GuildPermissions.Administrator ? $"/settings/{guildId}/soundpad" : $"/soundpad/{guildId}";
        var left = await sender.Send(new SendSoundpadBotAwayCommand(guildId, member.Id, member.GuildPermissions.Administrator), HttpContext.RequestAborted);
        return left.IsSuccess
            ? SoundpadBack(to, "success", text["Soundpad_Left"].Value)
            : SoundpadBack(to, "error", text.Message(left.Error.Description).Value);
    }

    /// <summary>A sound's audio, for listening in the browser.</summary>
    [HttpGet("/soundpad/{guildId}/sounds/{soundId:guid}.ogg")]
    public async Task<IActionResult> SoundAudio(ulong guildId, Guid soundId)
    {
        if (await GetDiscordMemberAsync(guildId) is null)
            return NotMember();
        var audio = await soundpadStore.AudioAsync(guildId, soundId, HttpContext.RequestAborted);
        return audio is null ? NotFound() : File(audio, "audio/ogg");
    }

    /// <summary>A sound's picture.</summary>
    [HttpGet("/soundpad/{guildId}/sounds/{soundId:guid}/picture")]
    public async Task<IActionResult> SoundPicture(ulong guildId, Guid soundId)
    {
        if (await GetDiscordMemberAsync(guildId) is null)
            return NotMember();
        var picture = await soundpadStore.PictureAsync(guildId, soundId, HttpContext.RequestAborted);
        if (picture is null)
            return NotFound();
        Response.Headers.CacheControl = "private, max-age=86400";
        return File(picture.Data, picture.ContentType);
    }

    [HttpGet("/settings/{guildId}/soundpad")]
    public async Task<IActionResult> SoundpadSettings(ulong guildId)
    {
        if (await GetAdministratorAsync(guildId) is not { } guild)
            return await ActivityForbiddenAsync(guildId);
        RememberServer(guildId);
        ViewData["NavGuildName"] = guild.Name;
        var cancel = HttpContext.RequestAborted;
        var data = (await sender.Send(new GetSoundpadAdminQuery(guildId), cancel)).Value;
        var (profiles, available) = await memberDirectory.GetMembersAsync(guildId, cancel);
        var people = profiles.Values.Where(profile => profile.InServer && !profile.IsBot)
            .OrderBy(profile => profile.DisplayName, StringComparer.CurrentCultureIgnoreCase).ToArray();
        var test = TempData["SoundpadTest"] is string lines ? VoiceTestLines.Read(lines) : null;
        return View("SoundpadSettings", new SoundpadSettingsPage(guildId, guild.Name, data, new MemberNames(profiles, available), people, test, SoundpadBanner(),
            HttpContext.RequestServices.GetRequiredService<IServerEmotes>().List(guildId)));
    }

    [HttpPost("/settings/{guildId}/soundpad")]
    public async Task<IActionResult> SaveSoundpadSettings(ulong guildId, bool enabled, string? whoCanCall, int callPrice, bool stayInChannel, int idleMinutes,
        bool leaveWhenAlone, int cooldownSeconds, int maxPerMinute, int maxSeconds, int queueSize, bool mustBeInChannel, bool adminsPlayFree,
        bool moveBusyBot, int volume)
    {
        if (await GetAdministratorAsync(guildId) is null)
            return StatusCode(StatusCodes.Status403Forbidden);
        await sender.Send(new SaveSoundpadSettingsCommand(new SoundpadSettings(guildId, enabled, SoundpadCallers.Normalize(whoCanCall), callPrice,
            stayInChannel, idleMinutes, leaveWhenAlone, cooldownSeconds, maxPerMinute, maxSeconds, queueSize, mustBeInChannel, adminsPlayFree,
            moveBusyBot, volume)), HttpContext.RequestAborted);
        return SoundpadBack($"/settings/{guildId}/soundpad", "success", text["Soundpad_Saved"].Value);
    }

    [HttpPost("/settings/{guildId}/soundpad/sounds")]
    [RequestSizeLimit(SoundpadRules.MaxFileBytes + 1024 * 1024)]
    public async Task<IActionResult> AddSound(ulong guildId, string? name, int price, int volume, IFormFile? file, string? emoji, IFormFile? picture,
        int cutStart = 0, int cutEnd = 0)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member || !member.GuildPermissions.Administrator)
            return StatusCode(StatusCodes.Status403Forbidden);
        const string to = "#sounds";
        if (file is null || file.Length == 0)
            return SoundpadBack($"/settings/{guildId}/soundpad{to}", "error", text["Soundpad_ChooseFile"].Value);
        if (file.Length > SoundpadRules.MaxFileBytes)
            return SoundpadBack($"/settings/{guildId}/soundpad{to}", "error", text.Message("The file is too big (8 MB at most).").Value);
        if (!SoundEmoji.IsValid(emoji))
            return SoundpadBack($"/settings/{guildId}/soundpad{to}", "error", text["Soundpad_BadEmoji"].Value);
        if (picture is { Length: > SoundpadRules.MaxPictureBytes })
            return SoundpadBack($"/settings/{guildId}/soundpad{to}", "error", text.Message("The picture must be a PNG, JPEG, GIF or WebP of 1 MB at most.").Value);
        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, HttpContext.RequestAborted);
        string title = string.IsNullOrWhiteSpace(name) ? Path.GetFileNameWithoutExtension(file.FileName) : name;
        var added = await sender.Send(new AddSoundCommand(guildId, title, price, volume == 0 ? 100 : volume, buffer.ToArray(), member.Id, emoji,
            await ReadAsync(picture), SoundCut.From(cutStart, cutEnd)), HttpContext.RequestAborted);
        return added.IsSuccess
            ? SoundpadBack($"/settings/{guildId}/soundpad{to}", "success", text["Soundpad_Added", added.Value.Name].Value)
            : SoundpadBack($"/settings/{guildId}/soundpad{to}", "error", text.Message(added.Error.Description).Value);
    }

    [HttpPost("/settings/{guildId}/soundpad/sounds/{soundId:guid}")]
    [RequestSizeLimit(SoundpadRules.MaxPictureBytes + 256 * 1024)]
    public async Task<IActionResult> UpdateSound(ulong guildId, Guid soundId, string? name, int price, int volume, bool enabled, string? emoji,
        IFormFile? picture, bool removePicture, int cutStart = 0, int cutEnd = 0)
    {
        if (await GetAdministratorAsync(guildId) is null)
            return StatusCode(StatusCodes.Status403Forbidden);
        if (!SoundEmoji.IsValid(emoji))
            return SoundpadBack($"/settings/{guildId}/soundpad#sounds", "error", text["Soundpad_BadEmoji"].Value);
        if (picture is { Length: > SoundpadRules.MaxPictureBytes })
            return SoundpadBack($"/settings/{guildId}/soundpad#sounds", "error", text.Message("The picture must be a PNG, JPEG, GIF or WebP of 1 MB at most.").Value);
        var updated = await sender.Send(new UpdateSoundCommand(guildId, soundId, name ?? "", price, volume, enabled, emoji, await ReadAsync(picture), removePicture,
            SoundCut.From(cutStart, cutEnd)),
            HttpContext.RequestAborted);
        return updated.IsSuccess
            ? SoundpadBack($"/settings/{guildId}/soundpad#sounds", "success", text["Soundpad_SoundSaved", updated.Value.Name].Value)
            : SoundpadBack($"/settings/{guildId}/soundpad#sounds", "error", text.Message(updated.Error.Description).Value);
    }

    [HttpPost("/settings/{guildId}/soundpad/sounds/{soundId:guid}/delete")]
    public async Task<IActionResult> DeleteSound(ulong guildId, Guid soundId)
    {
        if (await GetAdministratorAsync(guildId) is null)
            return StatusCode(StatusCodes.Status403Forbidden);
        await sender.Send(new DeleteSoundCommand(guildId, soundId), HttpContext.RequestAborted);
        return SoundpadBack($"/settings/{guildId}/soundpad#sounds", "success", text["Soundpad_Deleted"].Value);
    }

    [HttpPost("/settings/{guildId}/soundpad/bans")]
    public async Task<IActionResult> BanFromSoundpad(ulong guildId, ulong userId, string? reason)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member || !member.GuildPermissions.Administrator)
            return StatusCode(StatusCodes.Status403Forbidden);
        if (userId == 0)
            return SoundpadBack($"/settings/{guildId}/soundpad#bans", "error", text["Soundpad_PickMember"].Value);
        await sender.Send(new BanFromSoundpadCommand(guildId, userId, member.Id, reason), HttpContext.RequestAborted);
        return SoundpadBack($"/settings/{guildId}/soundpad#bans", "success", text["Soundpad_Banned"].Value);
    }

    [HttpPost("/settings/{guildId}/soundpad/bans/{userId}/remove")]
    public async Task<IActionResult> UnbanFromSoundpad(ulong guildId, ulong userId)
    {
        if (await GetAdministratorAsync(guildId) is null)
            return StatusCode(StatusCodes.Status403Forbidden);
        await sender.Send(new UnbanFromSoundpadCommand(guildId, userId), HttpContext.RequestAborted);
        return SoundpadBack($"/settings/{guildId}/soundpad#bans", "success", text["Soundpad_Unbanned"].Value);
    }

    /// <summary>The voice test: checks the audio libraries, joins the administrator's voice channel and plays a beep.</summary>
    [HttpPost("/settings/{guildId}/soundpad/test")]
    public async Task<IActionResult> TestSoundpadVoice(ulong guildId, [FromServices] ISoundpadVoice voice)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member || !member.GuildPermissions.Administrator)
            return StatusCode(StatusCodes.Status403Forbidden);
        ulong? channel = voice.MemberChannel(guildId, member.Id) ?? voice.State(guildId).ChannelId;
        if (channel is null)
            return SoundpadBack($"/settings/{guildId}/soundpad#voice", "error", text.Message("Join a voice channel first.").Value);
        var checks = await voice.TestAsync(guildId, channel.Value, HttpContext.RequestAborted);
        TempData["SoundpadTest"] = VoiceTestLines.Write(checks);
        bool ok = checks.All(check => check.Ok);
        return SoundpadBack($"/settings/{guildId}/soundpad#voice", ok ? "success" : "error", text[ok ? "Soundpad_TestOk" : "Soundpad_TestFailed"].Value);
    }

    private async Task<byte[]?> ReadAsync(IFormFile? file)
    {
        if (file is null || file.Length == 0)
            return null;
        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, HttpContext.RequestAborted);
        return buffer.ToArray();
    }

    private ISoundpadStore soundpadStore => HttpContext.RequestServices.GetRequiredService<ISoundpadStore>();

    private BannerModel? SoundpadBanner() =>
        TempData["SoundpadMessage"] is string message ? new BannerModel(TempData["SoundpadKind"] as string ?? "success", message) : null;

    private RedirectResult SoundpadBack(string to, string kind, string message)
    {
        TempData["SoundpadMessage"] = message;
        TempData["SoundpadKind"] = kind;
        return Redirect(to);
    }
}

/// <summary>The voice test's checks kept across the redirect, one "name|ok|detail" line each.</summary>
public static class VoiceTestLines
{
    public static string Write(IEnumerable<VoiceCheck> checks) =>
        string.Join('\n', checks.Select(check => $"{check.Name}|{(check.Ok ? 1 : 0)}|{check.Detail?.Replace('\n', ' ').Replace('|', '/')}"));

    public static IReadOnlyList<VoiceCheck> Read(string lines) => lines.Split('\n', StringSplitOptions.RemoveEmptyEntries)
        .Select(line => line.Split('|', 3))
        .Where(parts => parts.Length == 3)
        .Select(parts => new VoiceCheck(parts[0], parts[1] == "1", parts[2].Length == 0 ? null : parts[2]))
        .ToArray();
}
