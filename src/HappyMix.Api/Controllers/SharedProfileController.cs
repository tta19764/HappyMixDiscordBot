using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Home;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="Path">The link without the site's address; null without a link.</param>
/// <param name="Parts">What it shows: roles, titles, stats and places. Without a link, what a new one would show.</param>
public sealed record MyProfileShare(string? Path, IReadOnlyList<string> Parts);

public sealed record ProfileShareInput([Required, MaxLength(10)] IReadOnlyList<string> Parts);

/// <param name="ChannelId">One of the channels from getClipChannels.</param>
public sealed record ProfilePostInput(ulong ChannelId, [Required, MaxLength(10)] IReadOnlyList<string> Parts);

/// <summary>A profile for someone who isn't signed in.</summary>
/// <param name="Picture">The address of their background; null without one.</param>
/// <param name="MemberPage">Their page in HappyMix, for a signed-in member of the same server.</param>
public sealed record SharedProfilePage(string Server, string? ServerIconUrl, Person Person, MemberCard Card, string? Picture, IReadOnlyList<ProfileRanking> Rankings, string? MemberPage);

/// <summary>The link to one's own profile, and posting it in Discord.</summary>
[Route("api/v1/servers/{guildId}/me/share")]
[ServerMember]
public sealed class ProfileShareController(ISender sender, IDashboardDiscord discord, SharedPages pages) : ApiController
{
    [HttpGet(Name = "getMyProfileShare")]
    public async Task<ActionResult<MyProfileShare>> Get(ulong guildId, CancellationToken cancellationToken) => Mine(await FindAsync(guildId, cancellationToken));

    /// <summary>Makes the link, or changes what it shows.</summary>
    [HttpPut(Name = "saveMyProfileShare")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<MyProfileShare>> Save(ulong guildId, ProfileShareInput input, CancellationToken cancellationToken)
    {
        var saved = await sender.Send(new SaveProfileShareCommand(guildId, UserId, input.Parts), cancellationToken);
        if (saved.IsSuccess)
            pages.Forget(saved.Value.Token);
        return Answer(saved, Mine);
    }

    /// <summary>The link stops working at once; a new one is different.</summary>
    [HttpDelete(Name = "removeMyProfileShare")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Remove(ulong guildId, CancellationToken cancellationToken)
    {
        var share = await FindAsync(guildId, cancellationToken);
        await sender.Send(new RemoveProfileShareCommand(guildId, UserId), cancellationToken);
        if (share is not null)
            pages.Forget(share.Token);
        return NoContent();
    }

    /// <summary>Posts one's own profile with its link in a Discord channel. The link is made if there is none.</summary>
    [HttpPost("posts", Name = "postMyProfile")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Post(ulong guildId, ProfilePostInput input, CancellationToken cancellationToken)
    {
        if ((await discord.ClipPostChannelsAsync(guildId, UserId, cancellationToken)).All(channel => channel.Id != input.ChannelId))
            return Refused(new ErrorDescriptor("Share.NoChannel", "Combos_NoChannel"));
        var posted = await sender.Send(new PostProfileCommand(guildId, input.ChannelId, UserId, input.Parts, Host.DefaultTimeZone), cancellationToken);
        if (await FindAsync(guildId, cancellationToken) is { } share)
            pages.Forget(share.Token);
        return posted.IsSuccess ? NoContent() : Refused(posted.Error);
    }

    private async Task<ProfileShare?> FindAsync(ulong guildId, CancellationToken cancellationToken) =>
        (await sender.Send(new GetProfileShareQuery(guildId, UserId), cancellationToken)).Value;

    private static MyProfileShare Mine(ProfileShare? share) => new(share is null ? null : $"{SharedPages.Path}/{share.Token}", share?.Parts ?? ProfileShares.Parts);
}

/// <summary>The only part of the API that answers people who aren't signed in: a profile whose owner made a link to it.</summary>
[Route("api/v1/shared/{token}")]
[AllowAnonymous]
public sealed class SharedProfileController(ISender sender, IDashboardDiscord discord, SharedPages pages) : ApiController
{
    [HttpGet(Name = "getSharedProfile")]
    public async Task<ActionResult<SharedProfilePage>> Get(string token, CancellationToken cancellationToken)
    {
        if (await pages.FindAsync(token, cancellationToken) is not { } profile)
            return ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status404NotFound, "no-such-link");
        var (_, guildId, userId, _) = profile.Share;
        bool member = SiteUser.Id(User) is { } viewer && await discord.FindMemberAsync(guildId, viewer, cancellationToken: cancellationToken) is not null;
        return new SharedProfilePage(profile.Server.Name, profile.Server.IconUrl,
            new Person(profile.Person.Id, profile.Person.Name, profile.Person.AvatarUrl, profile.Looks.Count > 0 ? WornLooks.Of(profile.Looks) : null),
            profile.Card, SharedPages.PictureOf(profile), profile.Rankings, member ? $"{SitePages.Path}/servers/{guildId}/people/{userId}" : null);
    }

    [HttpGet("picture")]
    [ApiExplorerSettings(IgnoreApi = true)]
    public async Task<IActionResult> Picture(string token, CancellationToken cancellationToken) =>
        await pages.FindAsync(token, cancellationToken) is { } profile && (await sender.Send(new GetSharedPictureQuery(profile), cancellationToken)).Value is { } picture
            ? Pictures.Show(Response, picture) : NotFound();
}
