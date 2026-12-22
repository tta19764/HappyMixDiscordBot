using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Application.Soundpad;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="CanAdd">Whether this computer can turn files into sounds (it needs ffmpeg).</param>
/// <param name="Channel">The voice channel the bot is in now.</param>
/// <param name="Emojis">The server's own emojis, to choose from.</param>
public sealed record SoundList(IReadOnlyList<Sound> Sounds, int Most, int MaxSeconds, bool CanAdd, string? Channel, IReadOnlyList<ServerEmoji> Emojis);

public sealed class NewSound
{
    [Required] public IFormFile File { get; init; } = null!;
    [StringLength(SoundpadRules.MaxNameLength)] public string? Name { get; init; }
    [Range(0, SoundpadRules.MaxPrice)] public int Price { get; init; }
    [Range(SoundpadRules.MinVolume, SoundpadRules.MaxVolume)] public int Volume { get; init; } = 100;
    [StringLength(SoundpadRules.MaxEmojiLength)] public string? Emoji { get; init; }
    public IFormFile? Picture { get; init; }
    /// <summary>The part to keep, in milliseconds; an end of 0 keeps everything after the start.</summary>
    [Range(0, int.MaxValue)] public int CutStart { get; init; }
    [Range(0, int.MaxValue)] public int CutEnd { get; init; }
}

public sealed class SoundEdit
{
    [Required, StringLength(SoundpadRules.MaxNameLength)] public string Name { get; init; } = "";
    [Range(0, SoundpadRules.MaxPrice)] public int Price { get; init; }
    [Range(SoundpadRules.MinVolume, SoundpadRules.MaxVolume)] public int Volume { get; init; } = 100;
    public bool Enabled { get; init; }
    [StringLength(SoundpadRules.MaxEmojiLength)] public string? Emoji { get; init; }
    public IFormFile? Picture { get; init; }
    /// <summary>The part to keep, in milliseconds; an end of 0 keeps everything after the start.</summary>
    [Range(0, int.MaxValue)] public int CutStart { get; init; }
    [Range(0, int.MaxValue)] public int CutEnd { get; init; }
    public bool RemovePicture { get; init; }
}

/// <summary>The soundpad's sounds and the voice test, for administrators.</summary>
[Route("api/v1/servers/{guildId}/settings/soundpad")]
[ServerMember(Administrator = true)]
public sealed class SoundsController(ISender sender, IDashboardDiscord discord, ISoundpadVoice voice) : ApiController
{
    private static readonly ErrorDescriptor BadEmoji = new("Soundpad.Emoji", "Soundpad_BadEmoji");
    private static readonly ErrorDescriptor TooBig = new("Soundpad.TooBig", "The file is too big (8 MB at most).");
    private static readonly ErrorDescriptor BadPicture = new("Soundpad.Picture", "The picture must be a PNG, JPEG, GIF or WebP of 1 MB at most.");

    [HttpGet("sounds", Name = "getSounds")]
    public async Task<ActionResult<SoundList>> List(ulong guildId, CancellationToken cancellationToken)
    {
        var emojis = await discord.EmojisAsync(guildId, cancellationToken);
        return Answer(await sender.Send(new GetSoundpadAdminQuery(guildId), cancellationToken), data => new SoundList(data.Sounds, SoundpadRules.MaxSounds,
            data.Settings.MaxSeconds, data.CodecAvailable, data.Voice.ChannelName, emojis));
    }

    [HttpPost("sounds", Name = "addSound")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(SoundpadRules.MaxFileBytes + SoundpadRules.MaxPictureBytes + 256 * 1024)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<Sound>> Add(ulong guildId, [FromForm] NewSound input, CancellationToken cancellationToken)
    {
        if (input.File.Length > SoundpadRules.MaxFileBytes)
            return Refused(TooBig);
        if (Problem(input.Emoji, input.Picture) is { } problem)
            return Refused(problem);
        string name = string.IsNullOrWhiteSpace(input.Name) ? Path.GetFileNameWithoutExtension(input.File.FileName) : input.Name;
        return Answer(await sender.Send(new AddSoundCommand(guildId, name, input.Price, input.Volume, (await ReadAsync(input.File, cancellationToken))!, UserId, input.Emoji,
            await ReadAsync(input.Picture, cancellationToken), SoundCut.From(input.CutStart, input.CutEnd)), cancellationToken));
    }

    [HttpPut("sounds/{soundId:guid}", Name = "saveSound")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(SoundpadRules.MaxPictureBytes + 256 * 1024)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<Sound>> Save(ulong guildId, Guid soundId, [FromForm] SoundEdit input, CancellationToken cancellationToken) =>
        Problem(input.Emoji, input.Picture) is { } problem ? Refused(problem)
            : Answer(await sender.Send(new UpdateSoundCommand(guildId, soundId, input.Name, input.Price, input.Volume, input.Enabled, input.Emoji,
                await ReadAsync(input.Picture, cancellationToken), input.RemovePicture, SoundCut.From(input.CutStart, input.CutEnd)), cancellationToken));

    [HttpDelete("sounds/{soundId:guid}", Name = "deleteSound")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(ulong guildId, Guid soundId, CancellationToken cancellationToken)
    {
        await sender.Send(new DeleteSoundCommand(guildId, soundId), cancellationToken);
        return NoContent();
    }

    /// <summary>Checks the audio libraries, joins the administrator's voice channel and plays a beep.</summary>
    [HttpPost("test", Name = "testVoice")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<IReadOnlyList<VoiceCheck>>> Test(ulong guildId, CancellationToken cancellationToken) =>
        (voice.MemberChannel(guildId, UserId) ?? voice.State(guildId).ChannelId) is { } channel
            ? Ok(await voice.TestAsync(guildId, channel, cancellationToken))
            : Refused(new ErrorDescriptor("Soundpad.NoChannel", "Join a voice channel first."));

    private ErrorDescriptor? Problem(string? emoji, IFormFile? picture) =>
        !discord.IsEmoji(emoji) ? BadEmoji : picture is { Length: > SoundpadRules.MaxPictureBytes } ? BadPicture : null;

    private static async Task<byte[]?> ReadAsync(IFormFile? file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            return null;
        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, cancellationToken);
        return buffer.ToArray();
    }
}
