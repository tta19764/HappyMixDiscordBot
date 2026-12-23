using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Application.Soundpad;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Home;

/// <summary>What the member has to do before a sound can play.</summary>
public enum HomeSoundpadStep
{
    /// <summary>Nothing: sounds play now.</summary>
    Ready,
    /// <summary>Call the bot into their voice channel.</summary>
    Call,
    /// <summary>Join any voice channel first.</summary>
    JoinVoice,
    /// <summary>Join the channel the bot is in.</summary>
    JoinBot,
    /// <summary>Wait for an administrator to call the bot.</summary>
    AskAdmin
}

/// <summary><see cref="Price"/> is what this member pays.</summary>
public sealed record HomeSound(Guid Id, string Name, int Price, string? Emoji, bool HasPicture);

/// <summary>The soundpad's most played sounds; none when it is off or the member may not use it.</summary>
public sealed record HomeSoundpad(HomeSoundpadStep Step, string? Channel, string? Playing, Guid? PlayingId, int CallPrice, int CooldownLeft, IReadOnlyList<HomeSound> Sounds);

public static class SoundpadSteps
{
    /// <summary>The same rules as calling the bot and playing a sound, told before the member tries.</summary>
    public static HomeSoundpadStep Step(SoundpadSettings settings, ulong? bot, ulong? member, int peopleWithBot, bool isAdmin)
    {
        if (bot is not null && (!settings.MustBeInChannel || member == bot))
            return HomeSoundpadStep.Ready;
        bool mayCall = isAdmin || settings.WhoCanCall != SoundpadCallers.Admins;
        if (bot is not null && (member is null || !mayCall || (!isAdmin && !settings.MoveBusyBot && peopleWithBot > 0)))
            return HomeSoundpadStep.JoinBot;
        return !mayCall ? HomeSoundpadStep.AskAdmin : member is null ? HomeSoundpadStep.JoinVoice : HomeSoundpadStep.Call;
    }
}

public sealed record GetHomeSoundpadQuery(ulong GuildId, ulong UserId, bool IsAdmin) : IQuery<HomeSoundpad>;

internal sealed class HomeSoundpadHandler(ISender sender, ISoundpadVoice voice) : IQueryHandler<GetHomeSoundpadQuery, HomeSoundpad>
{
    internal const int Shown = 6;

    public async Task<Result<HomeSoundpad>> Handle(GetHomeSoundpadQuery query, CancellationToken cancellationToken)
    {
        var pad = (await sender.Send(new GetSoundpadQuery(query.GuildId, query.UserId), cancellationToken)).Value;
        var settings = pad.Settings;
        if (!settings.Enabled || pad.Ban is not null)
            return new HomeSoundpad(HomeSoundpadStep.JoinVoice, null, null, null, 0, 0, []);
        int others = pad.Voice.ChannelId is { } channel ? voice.PeopleIn(query.GuildId, channel) : 0;
        return new HomeSoundpad(SoundpadSteps.Step(settings, pad.Voice.ChannelId, pad.MemberChannel, others, query.IsAdmin), pad.Voice.ChannelName, pad.Voice.Playing?.Name, pad.Voice.Playing?.SoundId,
            SoundpadRules.PriceFor(settings.CallPrice, query.IsAdmin, settings), pad.CooldownLeft,
            pad.Sounds.OrderByDescending(sound => sound.Plays).ThenBy(sound => sound.Name, StringComparer.CurrentCultureIgnoreCase).Take(Shown)
                .Select(sound => new HomeSound(sound.Id, sound.Name, SoundpadRules.PriceFor(sound.Price, query.IsAdmin, settings), sound.Emoji, sound.HasPicture))
                .ToArray());
    }
}
