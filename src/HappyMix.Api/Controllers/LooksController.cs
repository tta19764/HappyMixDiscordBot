using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Looks;
using HappyMix.Application.Coins;
using HappyMix.Application.Looks;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="PaidUntil">Null: for good.</param>
/// <param name="GivenBy">Who gave it as a present.</param>
public sealed record MyLook(long Id, DateTimeOffset? PaidUntil, bool Renews, bool Worn, ulong? GivenBy);

/// <param name="Price">For a week; 0 when this member doesn't pay.</param>
/// <param name="Mine">Null when they don't have it.</param>
/// <param name="Earned">Set for a look that can't be rented, only earned: how far they are.</param>
public sealed record LookTile(string Id, LookKind Kind, bool Moving, int Price, MyLook? Mine, LookProgress? Earned);

/// <param name="Free">Administrators don't pay on this server, and this is one.</param>
public sealed record LooksPage(bool Enabled, bool Free, long Balance, IReadOnlyList<LookTile> Looks);

public sealed record LookInput([Required] string LookId);

public sealed record LookChange(bool Renews, bool Worn);

/// <param name="Price">Its own price; null: the price of its kind.</param>
/// <param name="Feat">What it is earned by; null for one that is rented.</param>
/// <param name="Goal">How much of it this server asks for; null: the usual <paramref name="UsualGoal"/>.</param>
public sealed record LookOnSale(string Id, LookKind Kind, bool Moving, int? Price, bool Hidden, LookFeat? Feat, int? Goal, int UsualGoal);

/// <param name="Until">Null: for good.</param>
public sealed record LookPresent(long Id, ulong UserId, string LookId, ulong By, DateTimeOffset? Until);

public sealed record LooksForAdmins(IReadOnlyList<LookOnSale> Looks, IReadOnlyList<LookPresent> Presents);

public sealed record LookPriceInput([Range(0, CoinRules.MaxPrice)] int? Price, bool Hidden, [Range(1, LookRules.MaxGoal)] int? Goal = null);

/// <param name="Days">Null: for good.</param>
public sealed record LookPresentInput(ulong UserId, [Required] string LookId, [Range(1, LookRules.MaxGiftDays)] int? Days);

/// <summary>Frames, badges, name styles and card effects that members rent for coins by the week or earn.</summary>
[Route("api/v1/servers/{guildId}/looks")]
[ServerMember]
public sealed class LooksController(ISender sender, ILookStore store, IDashboardDiscord discord) : ApiController
{
    [HttpGet("", Name = "getLooks")]
    public async Task<ActionResult<LooksPage>> Get(ulong guildId, CancellationToken cancellationToken)
    {
        var looks = (await sender.Send(new GetLooksQuery(guildId, UserId, Member.Administrator), cancellationToken)).Value;
        return new LooksPage(looks.Enabled, looks.Free, looks.Balance, looks.Offers.Select(offer => new LookTile(offer.Look.Id, offer.Look.Kind, offer.Look.Moving, offer.Price,
            offer.Mine is { } mine ? new MyLook(mine.Id, mine.PaidUntil, mine.Renews, mine.Worn, mine.GivenBy) : null, offer.Earned)).ToArray());
    }

    /// <summary>Pays a week and puts the look on.</summary>
    [HttpPost("rentals", Name = "rentLook")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public Task<ActionResult> Rent(ulong guildId, LookInput input, CancellationToken cancellationToken) =>
        SendAsync(new RentLookCommand(guildId, UserId, Member.Administrator, input.LookId), cancellationToken);

    /// <summary>Turns renewing on or off, and puts it on or takes it off.</summary>
    [HttpPut("rentals/{rentalId:long}", Name = "changeLook")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public Task<ActionResult> Change(ulong guildId, long rentalId, LookChange change, CancellationToken cancellationToken) =>
        SendAsync(new ChangeLookCommand(guildId, UserId, rentalId, change.Renews, change.Worn), cancellationToken);

    /// <summary>Own prices, hidden looks and presents, for the settings.</summary>
    [HttpGet("manage", Name = "getLooksForAdmins")]
    [ServerMember(Administrator = true)]
    public async Task<ActionResult<LooksForAdmins>> Manage(ulong guildId, CancellationToken cancellationToken)
    {
        var prices = (await store.PricesAsync(guildId, cancellationToken)).ToDictionary(price => price.LookId);
        return new LooksForAdmins(
            LookCatalog.All.Select(look => new LookOnSale(look.Id, look.Kind, look.Moving, prices.GetValueOrDefault(look.Id)?.Price, prices.GetValueOrDefault(look.Id)?.Hidden == true,
                look.Feat, prices.GetValueOrDefault(look.Id)?.Goal, look.Goal)).ToArray(),
            (await store.ListAsync(guildId, cancellationToken)).Where(rental => rental.GivenBy is not null)
                .Select(rental => new LookPresent(rental.Id, rental.UserId, rental.LookId, rental.GivenBy!.Value, rental.PaidUntil)).ToArray());
    }

    [HttpPut("manage/{lookId}", Name = "setLookPrice")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public Task<ActionResult> SetPrice(ulong guildId, string lookId, LookPriceInput input, CancellationToken cancellationToken) =>
        SendAsync(new SetLookPriceCommand(guildId, new LookPrice(lookId, input.Price, input.Hidden, input.Goal)), cancellationToken);

    /// <summary>Gives a look for free, for some days or for good.</summary>
    [HttpPost("presents", Name = "giveLook")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Give(ulong guildId, LookPresentInput input, CancellationToken cancellationToken) =>
        (await discord.PeopleAsync(guildId, cancellationToken)).GetValueOrDefault(input.UserId) is { InServer: true, IsBot: false }
            ? await SendAsync(new GiveLookCommand(guildId, input.UserId, input.LookId, input.Days, UserId), cancellationToken)
            : Refused(new ErrorDescriptor("Coins.PickMember", "Coins_PickMember"));

    [HttpDelete("presents/{rentalId:long}", Name = "takeLookBack")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public Task<ActionResult> TakeBack(ulong guildId, long rentalId, CancellationToken cancellationToken) =>
        SendAsync(new TakeLookBackCommand(guildId, rentalId), cancellationToken);

    private async Task<ActionResult> SendAsync(IRequest<Result> command, CancellationToken cancellationToken) =>
        await sender.Send(command, cancellationToken) is { IsFailure: true } refused ? Refused(refused.Error) : NoContent();
}
