using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Inventory;
using HappyMix.Bot.Services;
using MediatR;
using Microsoft.Extensions.Options;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>
/// Every 10 minutes: reads a few due Steam inventories and market prices (spaced out for Steam's limits), saves today's
/// value of each member, reads a few CSFloat prices by float (with a CSFloat key), and sends price alerts: a Discord DM and a dashboard bell notice on the server the alert was set on.
/// </summary>
[DisallowConcurrentExecution]
internal sealed partial class SteamInventoryJob(DiscordSocketClient discord, ISender sender, DashboardNotices notices, IOptions<CommunityDefaults> community,
    ILogger<SteamInventoryJob> logger) : IJob
{
    public async Task Execute(IJobExecutionContext context)
    {
        var cancel = context.CancellationToken;
        var alerts = await sender.Send(new RefreshInventoriesCommand(), cancel);
        if (alerts.IsFailure)
            return;
        await TellAsync(alerts.Value, cancel);
        await sender.Send(new RefreshFloatPricesCommand(), cancel);
    }

    private async Task TellAsync(IReadOnlyList<PriceAlert> alerts, CancellationToken cancel)
    {
        string language = community.Value.LanguageCode;
        foreach (var alert in alerts)
        {
            var watch = alert.Watch;
            string game = watch.Game == InventoryGame.Cs2 ? "CS2" : "Dota 2";
            string price, target;
            using (new CultureScope(language))
            {
                price = Price(alert.Price, watch.Currency);
                target = Price(watch.Target, watch.Currency);
            }
            string url = InventoryValuation.MarketUrl(watch.Game, watch.MarketHashName);
            bool written = false;
            if (discord.ConnectionState == ConnectionState.Connected)
            {
                // The text, plus a card with the item's picture that links to its market page.
                var card = new EmbedBuilder().WithTitle(watch.MarketHashName).WithUrl(url).WithDescription($"{game} · **{price}**")
                    .WithColor(new Color(0x72ddb4));
                if (InventoryValuation.IconUrl(alert.Icon, 256) is { } picture && picture.StartsWith("https://", StringComparison.Ordinal))
                    card.WithThumbnailUrl(picture);
                written = await SendAsync(watch.UserId, NotificationText.Get(language, "Inv_AlertDm", Format.Sanitize(watch.MarketHashName), game, price, target),
                    card.Build(), cancel);
            }
            await notices.AddAsync(watch.GuildId, watch.UserId, "PriceAlert", [watch.MarketHashName, price, target], $"/inventory/{watch.GuildId}#alerts",
                $"price-alert:{watch.Id:N}:{DateTimeOffset.UtcNow:yyyyMMddHH}", true, null, written ? [watch.UserId] : null, cancel);
        }
    }

    /// <summary>"$1,234.56", "€1,234.56" or "1 234,56 ₴", with the language's digit grouping.</summary>
    private static string Price(decimal amount, InventoryCurrency currency)
    {
        string number = amount.ToString("N2", System.Globalization.CultureInfo.CurrentCulture);
        return currency switch { InventoryCurrency.Uah => number + " ₴", InventoryCurrency.Eur => "€" + number, _ => "$" + number };
    }

    private async Task<bool> SendAsync(ulong recipient, string text, Embed card, CancellationToken cancellationToken)
    {
        try
        {
            var user = await discord.Rest.GetUserAsync(recipient, new RequestOptions { CancelToken = cancellationToken });
            if (user is null)
                return false;
            var channel = await user.CreateDMChannelAsync(new RequestOptions { CancelToken = cancellationToken });
            await channel.SendMessageAsync(text, embed: card, allowedMentions: AllowedMentions.None, options: new RequestOptions { CancelToken = cancellationToken });
            return true;
        }
        catch (Discord.Net.HttpException error)
        {
            LogNotSent(logger, recipient, error);
            return false;
        }
    }

    /// <summary>Formats numbers in the community's language for the DM, then puts the thread's culture back.</summary>
    private readonly struct CultureScope : IDisposable
    {
        private readonly System.Globalization.CultureInfo previous;

        public CultureScope(string language)
        {
            previous = System.Globalization.CultureInfo.CurrentCulture;
            System.Globalization.CultureInfo.CurrentCulture = System.Globalization.CultureInfo.GetCultureInfo(language is "uk" or "ru" ? language : "en");
        }

        public void Dispose() => System.Globalization.CultureInfo.CurrentCulture = previous;
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Price alert couldn't reach user {UserId}; their DMs may be closed")]
    private static partial void LogNotSent(ILogger logger, ulong userId, Exception error);
}
