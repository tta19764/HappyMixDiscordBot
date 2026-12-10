using System.Security.Claims;
using HappyMix.Application.Abstractions.Notifications;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>The bell in the side panel: a member's newest notices in a server and how many are new.</summary>
public sealed record BellModel(ulong GuildId, NoticeInbox Inbox)
{
    public const int Shown = 20;

    /// <summary>The icon of each kind of notice.</summary>
    public static string Icon(string kind) => kind switch
    {
        _ when kind.StartsWith("Newcomer", StringComparison.Ordinal) => "user-plus",
        _ when kind.StartsWith("Event", StringComparison.Ordinal) => "events",
        _ when kind.StartsWith("Group", StringComparison.Ordinal) => "groups",
        _ when kind.StartsWith("Poll", StringComparison.Ordinal) => "votes",
        _ when kind.StartsWith("Clip", StringComparison.Ordinal) => "films",
        "BirthdayToday" => "cake",
        "TitleWon" => "trophy",
        "MatchStarted" => "shield",
        "PostFailed" => "logs",
        _ => "bell"
    };
}

public sealed partial class DashboardController
{
    private static readonly TimeSpan LivePing = TimeSpan.FromSeconds(25);

    /// <summary>
    /// Server-sent events for one open tab: "hello" with the running version first, then "notify" when the bell has something
    /// new and "refresh" with a topic when part of the page changed. A ping every 25 seconds keeps proxies from closing it.
    /// </summary>
    [HttpGet("/live/{guildId}")]
    public async Task Live(ulong guildId, [FromServices] LiveHub hub, [FromServices] IHostApplicationLifetime lifetime)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
        {
            Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }
        Response.ContentType = "text/event-stream";
        Response.Headers.CacheControl = "no-cache, no-transform";
        Response.Headers["X-Accel-Buffering"] = "no";
        HttpContext.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
        var listener = hub.Join(guildId, member.Id, member.GuildPermissions.Administrator);
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(HttpContext.RequestAborted, lifetime.ApplicationStopping);
        try
        {
            await WriteEventAsync("retry: 3000\nevent: hello\ndata: " + LiveHub.Version + "\n\n", stop.Token);
            while (!stop.IsCancellationRequested)
            {
                using var wait = CancellationTokenSource.CreateLinkedTokenSource(stop.Token);
                wait.CancelAfter(LivePing);
                try
                {
                    string item = await listener.Events.Reader.ReadAsync(wait.Token);
                    await WriteEventAsync(item == "notify" ? "event: notify\ndata: 1\n\n" : "event: refresh\ndata: " + item["refresh:".Length..] + "\n\n",
                        stop.Token);
                }
                catch (OperationCanceledException) when (!stop.IsCancellationRequested)
                {
                    await WriteEventAsync(": ping\n\n", stop.Token);
                }
            }
        }
        catch (Exception error) when (error is OperationCanceledException or IOException or System.Threading.Channels.ChannelClosedException)
        {
            // The tab closed, or the bot is stopping: the browser reconnects by itself.
        }
        finally
        {
            hub.Leave(listener);
        }
    }

    private async Task WriteEventAsync(string text, CancellationToken cancellationToken)
    {
        await Response.WriteAsync(text, cancellationToken);
        await Response.Body.FlushAsync(cancellationToken);
    }

    /// <summary>The bell again (its count and list), for a tab that was told about a new notice.</summary>
    [HttpGet("/notices/{guildId}")]
    public async Task<IActionResult> Notices(ulong guildId, [FromServices] IDashboardNoticeStore notices)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return StatusCode(StatusCodes.Status403Forbidden);
        var inbox = await notices.InboxAsync(guildId, member.Id, member.GuildPermissions.Administrator, BellModel.Shown, HttpContext.RequestAborted);
        return PartialView("_Bell", new BellModel(guildId, inbox));
    }

    /// <summary>Opening the bell marks everything in it as seen.</summary>
    [HttpPost("/notices/{guildId}/read")]
    public async Task<IActionResult> ReadNotices(ulong guildId, [FromServices] IDashboardNoticeStore notices)
    {
        if (!ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out ulong userId) || discord.GetGuild(guildId) is null)
            return StatusCode(StatusCodes.Status403Forbidden);
        await notices.MarkReadAsync(guildId, userId, HttpContext.RequestAborted);
        return NoContent();
    }
}
