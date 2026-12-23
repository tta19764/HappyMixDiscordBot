using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Parcels;
using HappyMix.Application.Parcels;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;

namespace HappyMix.Api.Controllers;

/// <param name="StatusText">Nova Poshta's own words, in Ukrainian.</param>
/// <param name="Contents">What is inside; only when <paramref name="HasDetails"/>, like <paramref name="GoodsCost"/>.</param>
/// <param name="GoodsCost">What to pay for the goods, in hryvnias.</param>
/// <param name="HasOwnPhone">It has a phone of its own instead of the reader's saved one.</param>
/// <param name="ByKey">The reader's key found it.</param>
public sealed record ParcelCard(Guid Id, string Number, string? Label, ParcelPhase Phase, string? StatusText, string? FromCity, string? ToCity, string? Point, string? Contents,
    decimal? DeliveryCost, decimal? GoodsCost, bool? ReceiverPays, bool? Paid, decimal? Weight, DateTimeOffset? SentAt, DateTimeOffset? ExpectedAt, DateTimeOffset? ReceivedAt,
    DateOnly? PaidStorageFrom, bool HasDetails, bool HasOwnPhone, bool ByKey, DateTimeOffset AddedAt, DateTimeOffset ChangedAt, DateTimeOffset? CheckedAt, string Url);

/// <param name="Language">The language of the steps' names.</param>
/// <param name="Stops">Oldest first; empty when Nova Poshta shows no road.</param>
/// <param name="AskedAt">When Nova Poshta said so; it hides the road of received parcels, so this can be a while ago.</param>
/// <param name="Size">In centimetres, as 20×15×10.</param>
public sealed record ParcelRoadView(string Language, IReadOnlyList<ParcelStop> Stops, DateTimeOffset? AskedAt, string? Size, decimal? VolumeWeight);

/// <param name="Rejected">Nova Poshta doesn't take it any more.</param>
public sealed record ParcelKeyState(bool Rejected, DateTimeOffset? CheckedAt);

/// <summary>What to tell about, and where.</summary>
public sealed record ParcelMessages(bool Found, bool Moving, bool Ready, bool Received, bool Problem, bool Dm, bool Bell);

/// <param name="Phone">The saved phone with most digits hidden.</param>
/// <param name="Limit">The most parcels on the way at once.</param>
public sealed record ParcelList(IReadOnlyList<ParcelCard> Parcels, string? Phone, ParcelKeyState? Key, ParcelMessages Messages, int Limit, int EveryMinutes);

public sealed record NewParcel([Required, StringLength(60)] string Number, [StringLength(ParcelRules.MaxLabel)] string? Label, [StringLength(30)] string? Phone);

public sealed record ParcelName([StringLength(ParcelRules.MaxLabel)] string? Label);

/// <param name="Phone">Null forgets it.</param>
public sealed record ParcelPhone([StringLength(30)] string? Phone);

public sealed record NewParcelKey([Required, StringLength(100)] string Key);

/// <param name="Found">How many parcels the key added.</param>
public sealed record ParcelKeyAdded(int Found);

/// <summary>The reader's own Nova Poshta parcels. Nobody can read someone else's, administrators included.</summary>
[Route("api/v1/servers/{guildId}/parcels")]
[ServerMember]
[Tags("Parcels")]
public sealed class ParcelsController(ISender sender, IParcelNotifier notifier, IJobSchedule schedule, IMemoryCache memory) : ApiController
{
    private static readonly TimeSpan Between = TimeSpan.FromMinutes(1);

    [HttpGet(Name = "getParcels")]
    public async Task<ActionResult<ParcelList>> Get(ulong guildId, CancellationToken cancellationToken)
    {
        var overview = (await sender.Send(new GetParcelsQuery(UserId, guildId), cancellationToken)).Value;
        var access = overview.Access;
        int every = (await schedule.ListAsync(cancellationToken)).FirstOrDefault(job => job.Name == "check-parcels")?.Every ?? 30;
        return new ParcelList(overview.Parcels.Select(Card).ToArray(), overview.Phone, overview.HasKey ? new ParcelKeyState(access.KeyRejected, access.KeyCheckedAt) : null,
            new ParcelMessages(access.News.HasFlag(ParcelNews.Found), access.News.HasFlag(ParcelNews.Moving), access.News.HasFlag(ParcelNews.Ready),
                access.News.HasFlag(ParcelNews.Received), access.News.HasFlag(ParcelNews.Problem), access.Dm, access.Bell),
            ParcelRules.MaxOnTheWay, every);
    }

    /// <summary>Follows a parcel; answers with what Nova Poshta says about it now.</summary>
    [HttpPost(Name = "addParcel")]
    public async Task<ActionResult<ParcelCard>> Add(ulong guildId, NewParcel input, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new AddParcelCommand(UserId, guildId, input.Number, input.Label, input.Phone), cancellationToken), Card);

    /// <summary>Every step of the way; asks Nova Poshta at most once a minute.</summary>
    [HttpGet("{id:guid}/road", Name = "getParcelRoad")]
    public async Task<ActionResult<ParcelRoadView>> Road(ulong guildId, Guid id, CancellationToken cancellationToken)
    {
        string language = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName is var name && name is "uk" or "ru" ? name : "en";
        return Answer(await sender.Send(new AskParcelRoadCommand(UserId, id, language), cancellationToken),
            road => new ParcelRoadView(road?.Language ?? language, road?.Stops ?? [], road?.AskedAt, road?.Size, road?.VolumeWeight));
    }

    [HttpPut("{id:guid}/label", Name = "renameParcel")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Rename(ulong guildId, Guid id, ParcelName input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RenameParcelCommand(UserId, guildId, id, input.Label), cancellationToken));

    /// <summary>The phone on this one parcel, for parcels sent to someone else's.</summary>
    [HttpPut("{id:guid}/phone", Name = "saveParcelPhone")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Phone(ulong guildId, Guid id, ParcelPhone input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetParcelPhoneCommand(UserId, guildId, id, input.Phone), cancellationToken));

    [HttpDelete("{id:guid}", Name = "removeParcel")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Remove(ulong guildId, Guid id, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RemoveParcelCommand(UserId, guildId, id), cancellationToken));

    [HttpPost("{id:guid}/restore", Name = "restoreParcel")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Restore(ulong guildId, Guid id, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RestoreParcelCommand(UserId, guildId, id), cancellationToken));

    /// <summary>Asks Nova Poshta now, at most once a minute.</summary>
    [HttpPost("check", Name = "checkParcels")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Check(ulong guildId, CancellationToken cancellationToken)
    {
        if (!Once("check"))
            return Refused(new ErrorDescriptor("Parcels.JustChecked", "Parcels_JustChecked"));
        return Done(await sender.Send(new CheckMyParcelsCommand(UserId, guildId), cancellationToken));
    }

    /// <summary>The reader's own phone, used for every parcel without one of its own.</summary>
    [HttpPut("phone", Name = "saveMyPhone")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> MyPhone(ulong guildId, ParcelPhone input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SavePhoneCommand(UserId, guildId, input.Phone), cancellationToken));

    /// <summary>Tries the key first; it is saved only when Nova Poshta takes it, and never shown again.</summary>
    [HttpPut("key", Name = "saveParcelKey")]
    public async Task<ActionResult<ParcelKeyAdded>> Key(ulong guildId, NewParcelKey input, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new ConnectParcelKeyCommand(UserId, guildId, input.Key), cancellationToken), found => new ParcelKeyAdded(found));

    [HttpDelete("key", Name = "removeParcelKey")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> ForgetKey(ulong guildId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new ForgetParcelKeyCommand(UserId, guildId), cancellationToken));

    [HttpPut("messages", Name = "saveParcelMessages")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Messages(ulong guildId, ParcelMessages input, CancellationToken cancellationToken)
    {
        var news = (input.Found ? ParcelNews.Found : 0) | (input.Moving ? ParcelNews.Moving : 0) | (input.Ready ? ParcelNews.Ready : 0)
            | (input.Received ? ParcelNews.Received : 0) | (input.Problem ? ParcelNews.Problem : 0);
        return Done(await sender.Send(new SaveParcelNewsCommand(UserId, guildId, news, input.Dm, input.Bell), cancellationToken));
    }

    /// <summary>Sends the reader a sample direct message, to see that Discord lets the bot write to them.</summary>
    [HttpPost("messages/test", Name = "testParcelMessage")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Test(ulong guildId, CancellationToken cancellationToken)
    {
        if (!Once("test"))
            return Refused(new ErrorDescriptor("Parcels.JustSent", "Parcels_JustSent"));
        return await notifier.TestAsync(UserId, cancellationToken) ? NoContent() : Refused(new ErrorDescriptor("Parcels.DmClosed", "Parcels_DmClosed"));
    }

    private IActionResult Done(Result result) => result.IsFailure ? Refused(result.Error) : NoContent();

    private bool Once(string what)
    {
        var key = ("parcels", what, UserId);
        if (memory.TryGetValue(key, out _))
            return false;
        memory.Set(key, true, Between);
        return true;
    }

    private static ParcelCard Card(Parcel parcel)
    {
        var state = parcel.State;
        return new ParcelCard(parcel.Id, parcel.Number, parcel.Label, state.Phase, state.StatusText, state.FromCity, state.ToCity, state.Point, state.Contents, state.DeliveryCost,
            state.GoodsCost, state.ReceiverPays, state.Paid, state.Weight, state.SentAt, state.ExpectedAt, state.ReceivedAt, state.PaidStorageFrom, state.HasDetails,
            parcel.Phone is not null, parcel.ByKey, parcel.AddedAt, parcel.ChangedAt, parcel.CheckedAt, ParcelRules.TrackingUrl(parcel.Number));
    }
}
