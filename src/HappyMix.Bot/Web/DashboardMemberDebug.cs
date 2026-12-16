using Discord;
using Discord.WebSocket;
using HappyMix.Application.Live;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>What Discord shows for a member right now (empty values when they aren't in the bot's cache).</summary>
public sealed record MemberDiscordInfo(DateTimeOffset? JoinedAt, DateTimeOffset CreatedAt, IReadOnlyList<(string Name, string? Color)> Roles,
    string? VoiceChannel, string? VoiceState, string Status, IReadOnlyList<string> Shows, bool Pending, DateTimeOffset? BoostingSince,
    DateTimeOffset? TimedOutUntil, bool IsAdmin);

/// <summary>The administrators' page about one member.</summary>
/// <param name="Names">Names of the member's linked Discord accounts.</param>
public sealed record MemberDebugPage(ulong GuildId, string GuildName, MemberProfile Profile, MemberDiscordInfo Discord, MemberDebug Data,
    IReadOnlyDictionary<ulong, string> Names, TimeZoneInfo Zone, bool CanChange);

public sealed partial class DashboardController
{
    /// <summary>Everything kept about one member, for administrators finding out why something doesn't show.</summary>
    [HttpGet("/settings/{guildId}/members/{userId}")]
    public async Task<IActionResult> MemberDebug(ulong guildId, ulong userId, [FromServices] IConfiguration configuration)
    {
        if (await GetAdministratorAsync(guildId) is not { } guild)
            return await ActivityForbiddenAsync(guildId);
        RememberServer(guildId);
        ViewData["NavGuildName"] = guild.Name;
        var cancel = HttpContext.RequestAborted;
        var (members, _) = await memberDirectory.GetMembersAsync(guildId, cancel);
        if (!members.TryGetValue(userId, out var profile))
            return NotFound();
        var data = (await sender.Send(new GetMemberDebugQuery(guildId, userId), cancel)).Value;
        var user = guild.GetUser(userId);
        var info = new MemberDiscordInfo(user?.JoinedAt, SnowflakeUtils.FromSnowflake(userId),
            user?.Roles.Where(role => !role.IsEveryone).OrderByDescending(role => role.Position)
                .Select(role => (role.Name, role.Colors.PrimaryColor == Discord.Color.Default ? null : (string?)role.Colors.PrimaryColor.ToString())).ToArray() ?? [],
            user?.VoiceChannel?.Name,
            user?.VoiceChannel is null ? null : string.Join(", ", new[]
            {
                user.IsSelfMuted ? "self-muted" : null, user.IsMuted ? "server-muted" : null, user.IsSelfDeafened ? "self-deafened" : null,
                user.IsDeafened ? "server-deafened" : null, user.IsStreaming ? "streaming" : null, user.IsVideoing ? "video" : null
            }.OfType<string>()),
            user?.Status.ToString() ?? "unknown",
            user?.Activities?.Select(activity => activity.Type == ActivityType.CustomStatus ? $"Custom: {(activity as CustomStatusGame)?.State}" : $"{activity.Type}: {activity.Name}")
                .ToArray() ?? [],
            user?.IsPending ?? false, user?.PremiumSince, user?.TimedOutUntil, user?.GuildPermissions.Administrator ?? false);
        var names = data.LinkedAccounts.ToDictionary(id => id, id => members.TryGetValue(id, out var linked) && linked.DisplayName.Length > 0
            ? linked.DisplayName : id.ToString(Culture));
        return View("MemberDebug", new MemberDebugPage(guildId, guild.Name, profile, info, data, names,
            await GetGuildZoneAsync(guildId, cancel), BotOwners.Is(User, configuration)));
    }
}
