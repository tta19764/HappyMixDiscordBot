using System.Globalization;
using Discord;
using Discord.Interactions;
using HappyMix.Bot.Services;
using HappyMix.Application.Abstractions.Guilds;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Interactions;

/// <summary>
/// <c>/guest-invite</c>: the guest invite link of Membership → Temporary, made from Discord. Whoever joins with it is temporary
/// at once and is removed only after they have been in voice and left it.
/// </summary>
[RequireContext(ContextType.Guild)]
[RequireUserPermission(GuildPermission.Administrator)]
[DefaultMemberPermissions(GuildPermission.Administrator)]
public sealed class GuestInviteModule(IServiceProvider services, IOptions<CommunityDefaults> community) : InteractionModuleBase<SocketInteractionContext>
{
    private string Language => community.Value.LanguageCode;

    [SlashCommand("guest-invite", "Make an invite link for guests: they're temporary and removed after they leave voice.")]
    public async Task CreateAsync(
        [Summary(description: "How many people can join with the link"),
         Choice("1 person", 1), Choice("5 people", 5), Choice("10 people", 10), Choice("No limit", 0)] int uses = 1,
        [Summary(description: "How long the link works"),
         Choice("1 hour", 1), Choice("1 day", 24), Choice("1 week", 168)] int expires = 24,
        [Summary(description: "Channel the link opens (default: this channel)"),
         ChannelTypes(ChannelType.Voice, ChannelType.Text, ChannelType.Stage)] IGuildChannel? channel = null)
    {
        await DeferAsync(ephemeral: true);
        ulong channelId = channel?.Id ?? Context.Channel.Id;
        // Asked for when used, so the command can be registered (and checked) without the whole bot running.
        var newcomers = services.GetRequiredService<NewcomerWatcher>();
        var (invite, problem) = await newcomers.CreateInviteAsync(Context.Guild, channelId, Context.User.Id,
            HappyMix.Application.Abstractions.Activity.TemporaryInvites.UseChoices.Contains(uses) ? uses : 1,
            HappyMix.Application.Abstractions.Activity.TemporaryInvites.HourChoices.Contains(expires) ? expires : 24);
        if (invite is null)
        {
            await FollowupAsync(NotificationText.Get(Language, problem!), ephemeral: true);
            return;
        }
        string limit = uses == 0 ? NotificationText.Get(Language, "Newcomers_InviteNoLimit") : uses.ToString(CultureInfo.InvariantCulture);
        await FollowupAsync(NotificationText.Get(Language, "Guest_InviteMade", invite.Url, MentionUtils.MentionChannel(channelId), limit,
                NotificationText.Get(Language, "Newcomers_InviteFor_" + expires.ToString(CultureInfo.InvariantCulture))),
            ephemeral: true, allowedMentions: AllowedMentions.None);
    }
}
