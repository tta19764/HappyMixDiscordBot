using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Application.Home;
using HappyMix.Application.Soundpad;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <summary>The member's coins after paying for the sound.</summary>
public sealed record SoundQueued(long Coins);

public sealed record SoundpadJoined(string Channel);

/// <param name="Price">What this member pays.</param>
public sealed record PadSound(Guid Id, string Name, int Price, string? Emoji, bool HasPicture, int DurationMs, int Plays);

/// <param name="Sound">Null when they called the bot.</param>
/// <param name="Played">False when it couldn't be played and the coins came back.</param>
public sealed record PadPlay(ulong UserId, string? Sound, int Price, DateTimeOffset At, bool Played);

/// <param name="IdleMinutes">Minutes without a sound after which the bot leaves; null when it stays until someone sends it away.</param>
public sealed record PadRules(int CooldownSeconds, bool MustBeInChannel, int? IdleMinutes);

/// <summary>A sound that plays or waits for its turn, and who asked for it.</summary>
public sealed record PadWaiting(ulong UserId, Guid SoundId, string Sound, long PlayId)
{
    internal static PadWaiting Of(QueuedSound sound) => new(sound.UserId, sound.SoundId, sound.Name, sound.PlayId);
}

/// <summary>The soundpad as one member sees it.</summary>
/// <param name="Banned">An administrator turned it off for them; the reason may be missing.</param>
/// <param name="Coins">Null while the server has no coins.</param>
/// <param name="Channel">Where the bot is now.</param>
public sealed record SoundpadPage(bool Enabled, bool Banned, string? BanReason, HomeSoundpadStep Step, string? Channel, int Listeners, PadWaiting? Playing, IReadOnlyList<PadWaiting> Queue,
    int CallPrice, int CooldownLeft, bool MaySendAway, long? Coins, PadRules Rules, IReadOnlyList<PadSound> Sounds, IReadOnlyList<PadPlay> Recent);

/// <summary>Playing the server's sounds through the bot. Prices, waiting times and bans are checked by the commands.</summary>
[Route("api/v1/servers/{guildId}")]
[ServerMember]
public sealed class SoundpadController(ISender sender, ISoundpadVoice voice, ISoundpadStore sounds) : ApiController
{
    [HttpGet("soundpad", Name = "getSoundpad")]
    public async Task<ActionResult<SoundpadPage>> Page(ulong guildId, CancellationToken cancellationToken)
    {
        var pad = (await sender.Send(new GetSoundpadQuery(guildId, UserId), cancellationToken)).Value;
        var settings = pad.Settings;
        bool admin = Member.Administrator;
        int others = pad.Voice.ChannelId is { } channel ? voice.PeopleIn(guildId, channel) : 0;
        return new SoundpadPage(settings.Enabled, pad.Ban is not null, pad.Ban?.Reason, SoundpadSteps.Step(settings, pad.Voice.ChannelId, pad.MemberChannel, others, admin),
            pad.Voice.ChannelName, pad.Voice.Listeners, pad.Voice.Playing is { } now ? PadWaiting.Of(now) : null, pad.Voice.Waiting.Select(PadWaiting.Of).ToArray(), SoundpadRules.PriceFor(settings.CallPrice, admin, settings), pad.CooldownLeft,
            pad.Voice.ChannelId is { } bot && (admin || (pad.Ban is null && pad.MemberChannel == bot)), pad.CoinsOn ? pad.Balance : null,
            new PadRules(settings.CooldownSeconds, settings.MustBeInChannel, settings.StayInChannel ? null : settings.IdleMinutes),
            settings.Enabled && pad.Ban is null ? pad.Sounds.Select(sound => new PadSound(sound.Id, sound.Name, SoundpadRules.PriceFor(sound.Price, admin, settings), sound.Emoji,
                sound.HasPicture, sound.DurationMs, sound.Plays)).ToArray() : [],
            pad.Recent.Select(play => new PadPlay(play.UserId, play.SoundId is null ? null : play.Name, play.Price, play.At, play.Played)).ToArray());
    }

    /// <summary>Sends the bot out of voice.</summary>
    [HttpPost("soundpad/leave", Name = "sendSoundpadBotAway")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Leave(ulong guildId, CancellationToken cancellationToken) =>
        await sender.Send(new SendSoundpadBotAwayCommand(guildId, UserId, Member.Administrator), cancellationToken) is { IsFailure: true } refused
            ? Refused(refused.Error) : NoContent();

    /// <summary>A sound's audio, for listening in the browser.</summary>
    [HttpGet("soundpad/sounds/{soundId:guid}/audio")]
    [ApiExplorerSettings(IgnoreApi = true)]
    public async Task<IActionResult> Audio(ulong guildId, Guid soundId, CancellationToken cancellationToken) =>
        await sounds.AudioAsync(guildId, soundId, cancellationToken) is { } audio ? File(audio, "audio/ogg") : NotFound();

    [HttpGet("soundpad/sounds/{soundId:guid}/picture")]
    [ApiExplorerSettings(IgnoreApi = true)]
    public async Task<IActionResult> Picture(ulong guildId, Guid soundId, CancellationToken cancellationToken)
    {
        if (await sounds.PictureAsync(guildId, soundId, cancellationToken) is not { } picture)
            return NotFound();
        Response.Headers.CacheControl = "private, max-age=86400";
        return File(picture.Data, picture.ContentType);
    }

    [HttpGet("home/soundpad", Name = "getHomeSoundpad")]
    public async Task<ActionResult<HomeSoundpad>> Home(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetHomeSoundpadQuery(guildId, UserId, Member.Administrator), cancellationToken));

    [HttpPost("soundpad/sounds/{soundId:guid}/play", Name = "playSound")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<SoundQueued>> Play(ulong guildId, Guid soundId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new PlaySoundCommand(guildId, UserId, soundId, Member.Administrator), cancellationToken), coins => new SoundQueued(coins));

    /// <summary>Brings the bot into the member's voice channel.</summary>
    [HttpPost("soundpad/call", Name = "callSoundpadBot")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<SoundpadJoined>> Call(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new CallSoundpadBotCommand(guildId, UserId, Member.Administrator), cancellationToken), channel => new SoundpadJoined(channel));
}
