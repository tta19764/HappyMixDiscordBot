using HappyMix.Api;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>Tells open pages at once when something changed.</summary>
[Authorize]
[ApiExplorerSettings(IgnoreApi = true)]
public sealed class LiveController(LiveHub hub, IDashboardDiscord discord, IHostApplicationLifetime lifetime) : ControllerBase
{
    private static readonly TimeSpan LivePing = TimeSpan.FromSeconds(25);

    /// <summary>
    /// Server-sent events for one open tab: "hello" with the running version first, then "notify" when the bell has something
    /// new and "refresh" with a topic when part of the page changed. A ping every 25 seconds keeps proxies from closing it.
    /// </summary>
    [HttpGet("/live/{guildId}")]
    public async Task Live(ulong guildId)
    {
        if (SiteUser.Id(User) is not { } userId || await discord.FindMemberAsync(guildId, userId, true, HttpContext.RequestAborted) is not { } member)
        {
            Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }
        Response.ContentType = "text/event-stream";
        Response.Headers.CacheControl = "no-cache, no-transform";
        Response.Headers["X-Accel-Buffering"] = "no";
        HttpContext.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
        var listener = hub.Join(guildId, member.UserId, member.Administrator);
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
}
