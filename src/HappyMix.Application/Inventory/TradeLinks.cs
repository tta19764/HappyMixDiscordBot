using System.Globalization;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Inventory;

/// <summary>Steam's trade links: whoever has one can send its owner a trade offer, which the owner accepts or declines in Steam.</summary>
public static class TradeLinks
{
    /// <summary>The Steam account and the token of a pasted link; null when it isn't a trade link.</summary>
    public static (string SteamId, string Token)? Parse(string? link)
    {
        if (!Uri.TryCreate(link?.Trim(), UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps || uri.Host != "steamcommunity.com"
            || uri.AbsolutePath.TrimEnd('/') != "/tradeoffer/new")
            return null;
        var query = uri.Query.TrimStart('?').Split('&').Select(part => part.Split('=', 2)).Where(part => part.Length == 2)
            .ToLookup(part => part[0], part => part[1], StringComparer.Ordinal);
        return uint.TryParse(query["partner"].FirstOrDefault(), NumberStyles.None, CultureInfo.InvariantCulture, out uint partner) && partner > 0
            && query["token"].FirstOrDefault() is { Length: > 0 and <= 32 } token && token.All(letter => char.IsAsciiLetterOrDigit(letter) || letter is '-' or '_')
            ? ((GameStats.SteamIdBase + partner).ToString(CultureInfo.InvariantCulture), token) : null;
    }

    /// <summary>Steam's page of a new offer to the account's owner; null without a token.</summary>
    public static string? Of(SteamAccount account) => account is { Verified: true, TradeToken: { } token }
        && long.TryParse(account.SteamId, NumberStyles.None, CultureInfo.InvariantCulture, out long id)
        ? string.Create(CultureInfo.InvariantCulture, $"https://steamcommunity.com/tradeoffer/new/?partner={id - GameStats.SteamIdBase}&token={token}") : null;
}

/// <summary>Saves the trade link of one of the member's own proven Steam accounts.</summary>
public sealed record SaveTradeLinkCommand(ulong UserId, string Link) : ICommand;

public sealed record RemoveTradeLinkCommand(ulong UserId, string SteamId) : ICommand;

internal sealed class TradeLinkHandlers(IPlayerGameStore players) : ICommandHandler<SaveTradeLinkCommand>, ICommandHandler<RemoveTradeLinkCommand>
{
    private static readonly ErrorDescriptor BadLink = new("Inventory.TradeLink", "Inv_TradeBadLink");
    private static readonly ErrorDescriptor NotYours = new("Inventory.TradeNotYours", "Inv_TradeNotYours");

    public async Task<Result> Handle(SaveTradeLinkCommand command, CancellationToken cancellationToken)
    {
        if (TradeLinks.Parse(command.Link) is not var (steamId, token))
            return Result.Failure(BadLink);
        if (!(await players.ListSteamAsync(command.UserId)).Any(account => account.Verified && account.SteamId == steamId))
            return Result.Failure(NotYours);
        await players.SetTradeTokenAsync(command.UserId, steamId, token);
        return Result.Success();
    }

    public async Task<Result> Handle(RemoveTradeLinkCommand command, CancellationToken cancellationToken)
    {
        await players.SetTradeTokenAsync(command.UserId, command.SteamId, null);
        return Result.Success();
    }
}
