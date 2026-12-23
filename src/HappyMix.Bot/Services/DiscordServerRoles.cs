using Discord;
using Discord.Net;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Roles;

namespace HappyMix.Bot.Services;

/// <summary>Roles of a Discord server for the dashboard's roles page. Roles come from the live connection, members from the member list.</summary>
internal sealed partial class DiscordServerRoles(DiscordSocketClient discord, IMemberDirectory directory, ILogger<DiscordServerRoles> logger) : IServerRoles
{
    public async Task<RoleCensus?> ReadAsync(ulong guildId, bool fresh = false, CancellationToken cancellationToken = default)
    {
        if (discord.GetGuild(guildId) is not { } guild)
            return null;
        if (fresh)
            await directory.Forget(guildId);
        var (members, complete) = await directory.GetMembersAsync(guildId, cancellationToken);
        var holders = complete
            ? members.Values.Select(member => new RoleHolder(member.Id, member.DisplayName, member.IsBot, member.Roles)).ToArray()
            : guild.Users.Select(user => new RoleHolder(user.Id, user.DisplayName, user.IsBot, user.Roles.Where(role => !role.IsEveryone).Select(role => role.Id).ToArray())).ToArray();
        var channels = guild.Channels.Where(channel => channel is not SocketThreadChannel)
            .SelectMany(channel => channel.PermissionOverwrites.Where(rule => rule.TargetType == PermissionTarget.Role).Select(rule => rule.TargetId))
            .CountBy(id => id).ToDictionary();
        return new RoleCensus(guildId, guild.OwnerId, discord.CurrentUser.Id, guild.Roles.OrderByDescending(role => role.Position).ThenBy(role => role.Id)
            .Select(role => new GuildRole(role.Id, role.Name, role.Colors.PrimaryColor.RawValue == 0 ? null
                    : "#" + role.Colors.PrimaryColor.RawValue.ToString("x6", System.Globalization.CultureInfo.InvariantCulture),
                role.IsEveryone ? -1 : role.Position, role.Permissions.RawValue, role.IsHoisted, role.IsMentionable,
                role.Tags?.IsPremiumSubscriberRole == true ? RoleOrigin.Booster : role.IsManaged ? RoleOrigin.App : RoleOrigin.Server,
                channels.GetValueOrDefault(role.Id), role.CreatedAt)).ToArray(), holders, complete);
    }

    public Task<ulong> CreateAsync(ulong guildId, ulong adminId, RoleDraft role, CancellationToken cancellationToken = default) => RunAsync(guildId, async guild =>
    {
        var created = await ((IGuild)guild).CreateRoleAsync(role.Name, new GuildPermissions(role.Rights), new RoleColors(Read(role.Color)), role.Hoisted, role.Mentionable,
            Because(guild, adminId, cancellationToken));
        LogChange(logger, adminId, "created", created.Id, guildId, role.Rights);
        return created.Id;
    });

    public Task UpdateAsync(ulong guildId, ulong adminId, GuildRole before, RoleDraft role, CancellationToken cancellationToken = default) => RunAsync(guildId, async guild =>
    {
        if (guild.GetRole(before.Id) is not { } found)
            throw new ServerRoleException("The role is gone.");
        if (before.Name != role.Name || before.Color != role.Color || before.Hoisted != role.Hoisted || before.Mentionable != role.Mentionable || before.Rights != role.Rights)
            await found.ModifyAsync(change =>
            {
                if (before.Name != role.Name)
                    change.Name = role.Name;
                // Setting the color would end a gradient, so it is sent only when it was changed.
                if (before.Color != role.Color)
                    change.Colors = new RoleColors(Read(role.Color));
                if (before.Hoisted != role.Hoisted)
                    change.Hoist = role.Hoisted;
                if (before.Mentionable != role.Mentionable)
                    change.Mentionable = role.Mentionable;
                if (before.Rights != role.Rights)
                    change.Permissions = new GuildPermissions(role.Rights);
            }, Because(guild, adminId, cancellationToken));
        LogChange(logger, adminId, "changed", before.Id, guildId, role.Rights);
        return true;
    });

    public Task DeleteAsync(ulong guildId, ulong adminId, ulong roleId, CancellationToken cancellationToken = default) => RunAsync(guildId, async guild =>
    {
        if (guild.GetRole(roleId) is not { } role)
            return true;
        try
        {
            await role.DeleteAsync(Because(guild, adminId, cancellationToken));
            LogChange(logger, adminId, "deleted", roleId, guildId, role.Permissions.RawValue);
        }
        catch (HttpException error) when (error.DiscordCode == DiscordErrorCode.UnknownRole)
        {
            // Somebody was faster.
        }
        return true;
    });

    public Task<IReadOnlyList<ulong>> ChangeMembersAsync(ulong guildId, ulong adminId, IReadOnlyCollection<RoleChange> changes, CancellationToken cancellationToken = default) =>
        RunAsync<IReadOnlyList<ulong>>(guildId, async guild =>
        {
            var failed = new List<ulong>();
            foreach (var change in changes)
            {
                try
                {
                    foreach (ulong role in change.Add)
                        await discord.Rest.AddRoleAsync(guildId, change.UserId, role, Because(guild, adminId, cancellationToken));
                    foreach (ulong role in change.Remove)
                        await discord.Rest.RemoveRoleAsync(guildId, change.UserId, role, Because(guild, adminId, cancellationToken));
                    string added = string.Join(", ", change.Add), removed = string.Join(", ", change.Remove);
                    LogMember(logger, adminId, change.UserId, guildId, added, removed);
                }
                catch (HttpException error)
                {
                    string reason = error.Message;
                    LogRefused(logger, guildId, reason);
                    failed.Add(change.UserId);
                }
            }
            return failed;
        });

    private async Task<T> RunAsync<T>(ulong guildId, Func<SocketGuild, Task<T>> change)
    {
        if (discord.GetGuild(guildId) is not { } guild)
            throw new ServerRoleException("HappyMix isn't in the server.");
        try
        {
            return await change(guild);
        }
        catch (Exception error) when (error is HttpException or TimeoutException)
        {
            string reason = error.Message;
            LogRefused(logger, guildId, reason);
            throw new ServerRoleException(reason, error);
        }
        finally
        {
            // Without the members intent no event says that someone's roles changed.
            await directory.Forget(guildId);
        }
    }

    private static Color Read(string? color) => color is null ? Color.Default : new Color(Convert.ToUInt32(color[1..], 16));

    /// <summary>Who asked for it, for Discord's audit log: the bot is the one who acts there.</summary>
    private static RequestOptions Because(SocketGuild guild, ulong adminId, CancellationToken cancellationToken) => new()
    {
        AuditLogReason = $"HappyMix dashboard, by {guild.GetUser(adminId)?.Username ?? adminId.ToString(System.Globalization.CultureInfo.InvariantCulture)}", CancelToken = cancellationToken
    };

    [LoggerMessage(Level = LogLevel.Information, Message = "Administrator {AdminId} {What} role {RoleId} on server {GuildId}, permissions {Rights}")]
    private static partial void LogChange(ILogger logger, ulong adminId, string what, ulong roleId, ulong guildId, ulong rights);

    [LoggerMessage(Level = LogLevel.Information, Message = "Administrator {AdminId} changed roles of member {UserId} on server {GuildId}: gave [{Added}], took [{Removed}]")]
    private static partial void LogMember(ILogger logger, ulong adminId, ulong userId, ulong guildId, string added, string removed);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Discord refused a role change on server {GuildId}: {Reason}")]
    private static partial void LogRefused(ILogger logger, ulong guildId, string reason);
}
