using Discord;
using Discord.Net;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Guilds;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Services;

/// <summary>Gives and takes rented shop roles, and posts penalties to the server's chosen channel.</summary>
public sealed partial class CoinRoles(DiscordSocketClient discord, IOptions<CommunityDefaults> community, ILogger<CoinRoles> logger)
{
    /// <summary>Roles HappyMix can give: below its own highest role, not managed by an integration, not @everyone.</summary>
    public static bool CanGive(SocketGuild guild, SocketRole role) =>
        !role.IsEveryone && !role.IsManaged && guild.CurrentUser is { } me && me.GuildPermissions.ManageRoles && role.Position < me.Hierarchy;

    public Task<bool> GiveAsync(RoleRental rental) => ChangeAsync(rental, true);

    public Task<bool> TakeAsync(RoleRental rental) => ChangeAsync(rental, false);

    /// <summary>Running rentals whose member lacks the role (given while HappyMix was away, or removed by hand) get it again.</summary>
    public async Task RepairAsync(IEnumerable<RoleRental> active)
    {
        foreach (var rental in active)
            if (discord.GetGuild(rental.GuildId)?.GetUser(rental.UserId) is { } member && member.Roles.All(role => role.Id != rental.RoleId))
                await GiveAsync(rental);
    }

    /// <summary>Posts a penalty to the server's penalty channel, in the community's language. False when there is no channel or it can't be posted.</summary>
    public async Task<bool> PostPenaltyAsync(CoinSettings settings, ulong userId, long amount, string reason, ulong by, long balance)
    {
        if (settings.PenaltyChannelId == 0 || discord.GetGuild(settings.GuildId)?.GetTextChannel(settings.PenaltyChannelId) is not { } channel)
            return false;
        string language = community.Value.LanguageCode;
        var embed = new EmbedBuilder()
            .WithColor(new Color(0xD9, 0x53, 0x4F))
            .WithTitle(NotificationText.Get(language, "Coins_PenaltyPostTitle"))
            .WithDescription(NotificationText.Get(language, "Coins_PenaltyPost", MentionUtils.MentionUser(userId), amount, reason))
            .WithFooter(NotificationText.Get(language, "Coins_PenaltyPostFooter", balance))
            .WithCurrentTimestamp()
            .Build();
        try
        {
            await channel.SendMessageAsync(embed: embed, allowedMentions: new AllowedMentions { UserIds = [userId] });
            return true;
        }
        catch (HttpException error)
        {
            string reasonText = error.Message;
            LogPostFailed(logger, settings.GuildId, reasonText);
            return false;
        }
    }

    private async Task<bool> ChangeAsync(RoleRental rental, bool give)
    {
        if (discord.GetGuild(rental.GuildId) is not { } guild || guild.GetRole(rental.RoleId) is not { } role || !CanGive(guild, role))
            return false;
        if (guild.GetUser(rental.UserId) is not { } member)
            return false;
        try
        {
            if (give && member.Roles.All(item => item.Id != role.Id))
                await member.AddRoleAsync(role);
            else if (!give && member.Roles.Any(item => item.Id == role.Id))
                await member.RemoveRoleAsync(role);
            return true;
        }
        catch (HttpException error)
        {
            string reasonText = error.Message;
            LogRoleFailed(logger, rental.RoleId, rental.GuildId, reasonText);
            return false;
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't change rented role {Role} on server {Guild}: {Reason}")]
    private static partial void LogRoleFailed(ILogger logger, ulong role, ulong guild, string reason);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't post a penalty on server {Guild}: {Reason}")]
    private static partial void LogPostFailed(ILogger logger, ulong guild, string reason);
}
