using System.Globalization;
using System.Text.Json;
using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Parcels;
using HappyMix.Application.Abstractions.Quiet;
using HappyMix.Application.Parcels;
using HappyMix.Application.Quiet;
using HappyMix.Application.Abstractions.Guilds;
using MediatR;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Services;

/// <summary>A parcel message kept until do-not-disturb ends. The parcel is read again then, so it tells the newest state.</summary>
internal sealed record HeldParcel(ulong GuildId, ParcelMessage Message, Guid? ParcelId);

/// <summary>
/// Tells members about their parcels: a direct message that waits for do-not-disturb to end, and a notice in the
/// dashboard's bell. Only the member sees either. Phones stay silent about parcels, because Nova Poshta's own app tells it
/// better; only a key that stopped working is HappyMix's own news.
/// </summary>
internal sealed partial class DiscordParcelNotifier(DiscordSocketClient discord, ISender sender, IParcelStore store, DashboardNotices notices,
    IOptions<CommunityDefaults> community, IConfiguration configuration, ILogger<DiscordParcelNotifier> logger) : IParcelNotifier, IHeldMessageSender
{
    public string Kind => HeldKinds.Parcel;

    private string Language => community.Value.LanguageCode;

    public async Task TellAsync(ParcelNotice notice, CancellationToken cancellationToken)
    {
        bool written = notice.Dm && await WriteAsync(notice, cancellationToken);
        if (notice.Bell)
            await notices.AddAsync(notice.GuildId, notice.UserId, "Parcel" + notice.Message, notice.Parcel is { } about ? [Name(about), Place(about)] : [],
                Page(notice.GuildId, notice.Message), null, notice.Message == ParcelMessage.KeyStopped && !written, null, cancellationToken);
    }

    /// <summary>Whether the message was sent, or waits for do-not-disturb to end.</summary>
    private async Task<bool> WriteAsync(ParcelNotice notice, CancellationToken cancellationToken)
    {
        // A newer message about the same parcel replaces the one that waits.
        string payload = JsonSerializer.Serialize(new HeldParcel(notice.GuildId, notice.Message, notice.Parcel?.Id), HeldKinds.Json);
        if ((await sender.Send(new HoldIfQuietCommand(notice.UserId, Kind, notice.Parcel?.Id.ToString("N") ?? "key", payload), cancellationToken)).Value)
            return true;
        return await SendAsync(notice.UserId, notice.GuildId, notice.Message, notice.Parcel, cancellationToken);
    }

    public Task<bool> TestAsync(ulong userId, CancellationToken cancellationToken) => SendAsync(userId, null, ParcelMessage.Test, null, cancellationToken);

    public async Task<HeldDelivery> SendAsync(HeldMessage message, CancellationToken cancellationToken)
    {
        if (discord.ConnectionState != ConnectionState.Connected)
            return HeldDelivery.RetryLater;
        if (JsonSerializer.Deserialize<HeldParcel>(message.Payload, HeldKinds.Json) is not { } held)
            return HeldDelivery.Dropped;
        var parcel = held.ParcelId is { } id ? await store.FindAsync(message.UserId, id, cancellationToken) : null;
        // The member removed it meanwhile.
        if (held.ParcelId is not null && parcel is null)
            return HeldDelivery.Dropped;
        return await SendAsync(message.UserId, held.GuildId, held.Message, parcel, cancellationToken) ? HeldDelivery.Sent : HeldDelivery.Dropped;
    }

    private async Task<bool> SendAsync(ulong userId, ulong? guildId, ParcelMessage message, Parcel? parcel, CancellationToken cancellationToken)
    {
        if (discord.ConnectionState != ConnectionState.Connected)
            return false;
        var options = new RequestOptions { CancelToken = cancellationToken };
        try
        {
            if (await discord.Rest.GetUserAsync(userId, options) is not { } user)
                return false;
            var channel = await user.CreateDMChannelAsync(options);
            var buttons = new ComponentBuilder();
            if (parcel is not null)
                buttons.WithButton(Text("Parcels_Dm_Track"), style: ButtonStyle.Link, url: ParcelRules.TrackingUrl(parcel.Number));
            if (guildId is { } guild && Uri.TryCreate(configuration["Dashboard:PublicUrl"], UriKind.Absolute, out var site) && site.Scheme == Uri.UriSchemeHttps)
                buttons.WithButton(Text("Parcels_Dm_Open"), style: ButtonStyle.Link, url: new Uri(site, Page(guild, message)).ToString());
            await channel.SendMessageAsync(embed: Card(message, parcel), components: buttons.Build(), allowedMentions: AllowedMentions.None, options: options);
            return true;
        }
        // One message that can't be sent never keeps the others back.
        catch (Exception error) when (error is Discord.Net.HttpException or HttpRequestException or TimeoutException
                                      || (error is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            LogNotSent(logger, userId, error);
            return false;
        }
    }

    private Embed Card(ParcelMessage message, Parcel? parcel)
    {
        var card = new EmbedBuilder().WithColor(new Color(message switch
        {
            ParcelMessage.Ready or ParcelMessage.Received or ParcelMessage.Test => 0x72ddb4u,
            ParcelMessage.Problem or ParcelMessage.KeyStopped => 0xe5735fu,
            _ => 0x7fb2e5u
        }));
        if (parcel is null)
            return card.WithTitle(Text(message == ParcelMessage.Test ? "Parcels_Dm_Test" : "Parcels_Dm_KeyStopped"))
                .WithDescription(Text(message == ParcelMessage.Test ? "Parcels_Dm_TestBody" : "Parcels_Dm_KeyStoppedBody")).Build();
        var state = parcel.State;
        card.WithTitle(Cut(Text("Parcels_Dm_" + message, Format.Sanitize(Name(parcel)))));
        if (state.StatusText is { } status)
            card.WithDescription(Cut(Format.Sanitize(status)));
        Field("Parcels_Dm_Point", state.Point);
        if (state.Phase is ParcelPhase.Created or ParcelPhase.Moving or ParcelPhase.Courier && state.ExpectedAt is { } expected)
            card.AddField(Text("Parcels_Dm_Expected"), TimestampTag.FormatFromDateTimeOffset(expected, TimestampTagStyles.ShortDateTime), true);
        if (state.Phase != ParcelPhase.Received && state.Paid != true)
        {
            Money("Parcels_Dm_Goods", state.GoodsCost);
            Money("Parcels_Dm_Delivery", state.ReceiverPays == true ? state.DeliveryCost : null);
        }
        if (state.Phase == ParcelPhase.Ready && state.PaidStorageFrom is { } from)
            card.AddField(Text("Parcels_Dm_PaidStorage"), from.ToString("d MMMM", Culture), true);
        return card.WithFooter(parcel.Number).Build();

        void Field(string label, string? value)
        {
            if (value is not null)
                card.AddField(Text(label), Cut(Format.Sanitize(value)));
        }
        void Money(string label, decimal? amount)
        {
            if (amount is { } hryvnias)
                card.AddField(Text(label), hryvnias.ToString("N2", Culture) + " ₴", true);
        }
    }

    private CultureInfo Culture => CultureInfo.GetCultureInfo(Language is "uk" or "ru" ? Language : "en");

    private string Text(string key, params object[] values) => NotificationText.Get(Language, key, values);

    private static string Cut(string text) => text.Length <= 250 ? text : text[..249] + "…";

    private static string Name(Parcel parcel) => parcel.Label ?? parcel.State.Contents ?? parcel.Number;

    private static string Place(Parcel parcel) => parcel.State.Point ?? parcel.State.ToCity ?? parcel.Number;

    private static string Page(ulong guildId, ParcelMessage message) =>
        $"/app/servers/{guildId.ToString(CultureInfo.InvariantCulture)}/parcels{(message == ParcelMessage.KeyStopped ? "/details" : "")}";

    [LoggerMessage(Level = LogLevel.Information, Message = "Parcel message couldn't reach user {UserId}; their DMs may be closed")]
    private static partial void LogNotSent(ILogger logger, ulong userId, Exception error);
}
