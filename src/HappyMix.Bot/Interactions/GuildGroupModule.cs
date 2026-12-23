using Discord;
using Discord.Interactions;
using Discord.WebSocket;
using HappyMix.Application.Guilds;
using HappyMix.Bot.Services;
using MediatR;

namespace HappyMix.Bot.Interactions;

[Group("group", "Manage saved gaming groups in this server.")]
[RequireContext(ContextType.Guild)]
public sealed partial class GuildGroupModule(ISender sender, Microsoft.Extensions.Options.IOptions<HappyMix.Infrastructure.PandaScore.PandaScoreOptions> options)
    : InteractionModuleBase<SocketInteractionContext>
{
    private const int DescriptionLimit = 200;

    private bool CanModerate => Context.User is SocketGuildUser user &&
        (user.GuildPermissions.ManageGuild || user.GuildPermissions.Administrator);

    [SlashCommand("create", "Create an invite-only gaming group.")]
    public Task CreateAsync([Summary(description: "A name no other group here has.")] string name,
        [MaxLength(DescriptionLimit), Summary(description: "What the group is for (optional).")] string? description = null,
        [Summary(description: "The first game (optional).")] string? game = null,
        [Summary(description: "Steam App ID or store link (optional).")] string? steam = null) =>
        ExecuteAsync(new CreateGroupCommand(Actor, name, description,
            (Context.User as IGuildUser)?.RoleIds.ToArray() ?? [], game is null && steam is null ? null : [new GroupGameInput(game ?? "", steam)]), "Group created.");

    private GroupActor Actor => new(Context.Guild.Id, Context.User.Id, CanModerate);

    [SlashCommand("invite", "Invite a server member to a group.")]
    public async Task InviteAsync([Autocomplete<GroupNameAutocomplete>, Summary(description: "The group.")] string name, [Summary(description: "The member.")] IUser member)
    {
        if (member.IsBot || member is not IGuildUser guildMember || guildMember.GuildId != Context.Guild.Id)
        {
            await RespondAsync("Choose a human member of this server.", ephemeral: true);
            return;
        }

        Guid token = Guid.NewGuid();
        await ExecuteAsync(new InviteGroupMemberCommand(Actor, name, member.Id, token), async () =>
            await GroupInviteMessages.SendAsync(sender, member, Context.Guild.Id, Context.Guild.Name, name, token)
                ? "Invitation saved and sent by DM."
                : "Invitation saved. DM delivery failed. The member can use /group list, then /group join, or answer on the dashboard.");
    }

    [SlashCommand("join", "Accept a group invitation.")]
    public Task JoinAsync([Autocomplete<GroupNameAutocomplete>, Summary(description: "The group.")] string name) =>
        ExecuteAsync(new ResolveGroupInviteCommand(Actor, name, null, true), "You joined the group.");

    [SlashCommand("leave", "Leave a group.")]
    public Task LeaveAsync([Autocomplete<GroupNameAutocomplete>, Summary(description: "The group.")] string name) =>
        ExecuteAsync(new LeaveGroupCommand(Actor, name), "You left the group.");

    [SlashCommand("remove", "Remove a member or revoke an invitation.")]
    public Task RemoveAsync([Autocomplete<GroupNameAutocomplete>, Summary(description: "The group.")] string name, [Summary(description: "The member.")] IUser member) =>
        ExecuteAsync(new RemoveGroupMemberCommand(Actor, name, member.Id), "Membership or invitation removed.");

    [SlashCommand("request-join", "Ask to join an open group; its organizer gets a message.")]
    public Task RequestJoinAsync([Autocomplete<GroupNameAutocomplete>, Summary(description: "The group.")] string name) =>
        WithGroupAsync(name, id => new RequestToJoinGroupCommand(Actor, id), "Request sent. The organizer will get a message.");

    [SlashCommand("suggest-game", "Suggest a game for a group you belong to.")]
    public Task SuggestGameAsync([Autocomplete<GroupNameAutocomplete>, Summary(description: "The group.")] string name, [Summary(description: "The game's name.")] string game,
        [Summary(description: "Steam App ID or store link (optional).")] string? steam = null) =>
        WithGroupAsync(name, id => new SuggestGroupGameCommand(Actor, id, game, steam), "Suggestion sent to the organizer.");

    private async Task WithGroupAsync(string name, Func<Guid, GroupCommand> command, string message)
    {
        var found = await sender.Send(new FindGroupQuery(Actor, name));
        if (found.IsFailure)
        {
            await RespondAsync(found.Error.Description, ephemeral: true);
            return;
        }
        await ExecuteAsync(command(found.Value), message);
    }

    [SlashCommand("list", "List your groups, their members, and pending invitations.")]
    public async Task ListAsync([MinValue(1)] int page = 1)
    {
        await DeferAsync(ephemeral: true);
        var visible = (await sender.Send(new GetVisibleGroupsQuery(Actor, false))).Value;
        if (visible.Length == 0)
        {
            await ReplyAsync("You have no groups or invitations in this server.");
            return;
        }

        var sections = visible.SelectMany(group =>
        {
            string heading = $"**{group.Name}** · {group.Members.Length} members" +
                (group.Invites.Contains(Context.User.Id) ? " · invited" : "");
            if (group.Description is { } description)
                heading += $"\n{description}";

            if (group.Members.Length == 0)
                return [heading];

            return group.Members.Chunk(40).Select((members, index) =>
                (index == 0 ? heading : $"**{group.Name}** · continued") + "\n" +
                string.Join(", ", members.Select(MentionUtils.MentionUser)));
        });

        var pages = new List<string>();
        string current = "";
        foreach (string section in sections)
        {
            if (current.Length + section.Length + 2 > 1900)
            {
                pages.Add(current);
                current = "";
            }
            current = current.Length == 0 ? section : $"{current}\n\n{section}";
        }
        pages.Add(current);

        await ReplyAsync(page < 1 || page > pages.Count ? $"Choose a page from 1 to {pages.Count}."
            : pages[page - 1] + (pages.Count > 1 ? $"\n\nPage {page} of {pages.Count}" : ""));
    }

    private Task ExecuteAsync(GroupCommand command, string message) =>
        ExecuteAsync(command, () => Task.FromResult(message));

    private async Task ExecuteAsync(GroupCommand command, Func<Task<string>> onSuccess)
    {
        await DeferAsync(ephemeral: true);
        var result = await sender.Send(command);
        if (result.IsFailure)
        {
            await ReplyAsync(result.Error.Description);
            return;
        }

        string message = await onSuccess();
        if (result.Value.RoleSyncFailed)
            message += " A server moderator can repair the Discord roles on the Groups page of the dashboard.";
        await ReplyAsync(message);
    }

    private Task<IUserMessage> ReplyAsync(string message) => ModifyOriginalResponseAsync(response =>
    {
        response.Content = message;
        response.AllowedMentions = AllowedMentions.None;
    });
}
