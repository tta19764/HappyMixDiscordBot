using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Notifications;
using HappyMix.Application.Abstractions.Looks;
using HappyMix.Application.Guilds;
using HappyMix.Application.Looks;
using HappyMix.Application.Home;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <summary>The opened server and what the signed-in person may do in it.</summary>
/// <param name="CanModerate">May manage every group (Manage Server or Administrator).</param>
/// <param name="TimeZone">The server's time zone, like Europe/Kyiv: times on the page are in it.</param>
public sealed record ServerDetails(ulong Id, string Name, string? IconUrl, int MemberCount, bool Administrator, bool CanModerate, string TimeZone);

/// <param name="Looks">What they wear; null when nothing.</param>
public sealed record Person(ulong Id, string Name, string? AvatarUrl, WornLooks? Looks);

/// <summary>Ids of the looks rented for coins.</summary>
public sealed record WornLooks(string? Frame, string? Badge, string? Name, string? Font, string? Plate, string? Effect)
{
    internal static WornLooks Of(IReadOnlyList<Look> looks)
    {
        string? Of(LookKind kind) => looks.FirstOrDefault(look => look.Kind == kind)?.Id;
        return new WornLooks(Of(LookKind.Frame), Of(LookKind.Badge), Of(LookKind.Name), Of(LookKind.Font), Of(LookKind.Plate), Of(LookKind.Effect));
    }
}

/// <summary>A line in the bell, already in the reader's language. <see cref="Kind"/> picks its icon.</summary>
public sealed record Notice(long Id, string Kind, string Text, string? Url, DateTimeOffset At, bool Unread);

public sealed record NoticeList(IReadOnlyList<Notice> Notices, int Unread);

public sealed record PinnedPageInput([Required, StringLength(200)] string Path, [Required, StringLength(60)] string Label);

/// <summary>The frame around every page of one server: who is in it, the menu's numbers, pinned pages and notices.</summary>
[Route("api/v1/servers/{guildId}")]
[ServerMember]
public sealed class ServerController(ISender sender, IDashboardDiscord discord, IDashboardNoticeStore notices) : ApiController
{
    private const int NoticesShown = 20;

    [HttpGet(Name = "getServer")]
    public async Task<ActionResult<ServerDetails>> Get(ulong guildId, CancellationToken cancellationToken)
    {
        // The start page opens the server used last.
        Response.Cookies.Append(SessionController.LastServerCookie, guildId.ToString(CultureInfo.InvariantCulture), new CookieOptions
        {
            HttpOnly = true, IsEssential = true, SameSite = SameSiteMode.Lax, Secure = Request.IsHttps, MaxAge = TimeSpan.FromDays(180)
        });
        var settings = await sender.Send(new GetGuildSettingsQuery(guildId), cancellationToken);
        string zone = settings.IsSuccess && settings.Value?.TimeZoneId is { Length: > 0 } own ? own : Host.DefaultTimeZone;
        // Browsers know only IANA names.
        if (TimeZoneInfo.TryConvertWindowsIdToIanaId(zone, out string? iana))
            zone = iana;
        var server = Member.Server;
        return new ServerDetails(server.Id, server.Name, server.IconUrl, server.MemberCount, Member.Administrator, Member.CanModerate, zone);
    }

    /// <summary>Names and pictures of the server's members, for every place that has only an id.</summary>
    [HttpGet("people", Name = "getPeople")]
    public async Task<ActionResult<IReadOnlyList<Person>>> People(ulong guildId, CancellationToken cancellationToken)
    {
        var worn = (await sender.Send(new GetWornLooksQuery(guildId), cancellationToken)).Value;
        return Ok((await discord.PeopleAsync(guildId, cancellationToken)).Values.Where(person => person.InServer)
            .Select(person => new Person(person.Id, person.Name, person.AvatarUrl, worn.TryGetValue(person.Id, out var looks) ? WornLooks.Of(looks) : null)).ToArray());
    }

    [HttpGet("navigation", Name = "getNavigation")]
    public async Task<ActionResult<NavigationCounts>> Navigation(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetNavigationCountsQuery(Member.Actor, Member.Administrator), cancellationToken));

    [HttpGet("pins", Name = "getPins")]
    public async Task<ActionResult<IReadOnlyList<PinnedPage>>> Pins(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetPinnedPagesQuery(guildId, UserId), cancellationToken));

    [HttpPut("pins", Name = "savePins")]
    public async Task<ActionResult<IReadOnlyList<PinnedPage>>> SavePins(ulong guildId, IReadOnlyList<PinnedPageInput> pages, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new SavePinnedPagesCommand(guildId, UserId, pages.Select(page => new PinnedPage(page.Path, page.Label)).ToArray()), cancellationToken));

    /// <summary>The pages in the bar at the bottom of a phone, on the site and in the app; empty for the usual ones.</summary>
    [HttpGet("bar", Name = "getBar")]
    public async Task<ActionResult<IReadOnlyList<string>>> Bar(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetBarQuery(guildId, UserId), cancellationToken));

    [HttpPut("bar", Name = "saveBar")]
    public async Task<ActionResult<IReadOnlyList<string>>> SaveBar(ulong guildId, IReadOnlyList<string> pages, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new SaveBarCommand(guildId, UserId, pages), cancellationToken));

    [HttpGet("notices", Name = "getNotices")]
    public async Task<ActionResult<NoticeList>> Notices(ulong guildId, CancellationToken cancellationToken)
    {
        var inbox = await notices.InboxAsync(guildId, UserId, Member.Administrator, NoticesShown, cancellationToken);
        return new NoticeList(inbox.Notices.Select(notice => new Notice(notice.Id, notice.Kind,
            NoticeText.Of(notice.Kind, notice.Args, Host.Translate), notice.Url, notice.At, notice.Id > inbox.ReadUpTo)).ToArray(), inbox.Unread);
    }

    /// <summary>Opening the bell marks everything in it as seen.</summary>
    [HttpPost("notices/read", Name = "readNotices")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> ReadNotices(ulong guildId, CancellationToken cancellationToken)
    {
        await notices.MarkReadAsync(guildId, UserId, cancellationToken);
        return NoContent();
    }
}
