using Discord.Interactions;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Home;
using HappyMix.Bot.Services;
using MediatR;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Interactions;

public sealed class ProfileModule(ISender sender, IServiceProvider services, IOptions<CommunityDefaults> community, IOptions<HappyMix.Infrastructure.PandaScore.PandaScoreOptions> options)
    : InteractionModuleBase<SocketInteractionContext>
{
    [SlashCommand("profile", "Post your profile in this channel, with a link anyone can open.")]
    [Discord.Interactions.RequireContext(ContextType.Guild)]
    public async Task ProfileAsync()
    {
        await DeferAsync(ephemeral: true);
        string T(string key) => NotificationText.Get(community.Value.LanguageCode, key);
        // Without the dashboard there is no page to open.
        if (services.GetService(typeof(IDashboardDiscord)) is not IDashboardDiscord discord)
            await FollowupAsync("The web dashboard is unavailable.", ephemeral: true);
        else if ((await discord.ClipPostChannelsAsync(Context.Guild.Id, Context.User.Id)).All(channel => channel.Id != Context.Channel.Id))
            await FollowupAsync(T("Combos_NoChannel"), ephemeral: true);
        else
        {
            var posted = await sender.Send(new PostProfileCommand(Context.Guild.Id, Context.Channel.Id, Context.User.Id, null, options.Value.TimeZoneId));
            await FollowupAsync(T(posted.IsSuccess ? "App_Share_Done" : posted.Error.Description), ephemeral: true);
        }
    }
}
