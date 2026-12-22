using HappyMix.Application.Home;
using HappyMix.Application.Soundpad;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <summary>The member's coins after paying for the sound.</summary>
public sealed record SoundQueued(long Coins);

public sealed record SoundpadJoined(string Channel);

/// <summary>Playing the server's sounds through the bot. Prices, waiting times and bans are checked by the commands.</summary>
[Route("api/v1/servers/{guildId}")]
[ServerMember]
public sealed class SoundpadController(ISender sender) : ApiController
{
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
