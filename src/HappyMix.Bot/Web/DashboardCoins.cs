using Discord.WebSocket;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Coins;
using HappyMix.Application.Esports;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>A role on the shop shelf: its name and colour from Discord, and whether HappyMix can give it.</summary>
public sealed record ShopItem(ShopRole Role, string Name, string Color, bool CanGive);

/// <summary>The Coins page: a member's balance and history, the shop, the leaderboard, their bets, and for administrators penalties.</summary>
public sealed record CoinsPage(ulong GuildId, string GuildName, bool IsAdmin, string Tab, CoinsOverview Mine, IReadOnlyList<ShopItem> Shop,
    IReadOnlyList<(MemberProfile Member, CoinTotal Total)> Board, bool BoardWeek, IReadOnlyList<CoinEntry> Penalties, MemberNames Names,
    IReadOnlyList<MemberProfile> People, BannerModel? Banner, ulong Me)
{
    /// <summary>The server's appeals: everyone sees their own, administrators all of them.</summary>
    public IReadOnlyList<CoinAppeal> Appeals { get; init; } = [];

    public CoinAppeal? AppealOf(long entryId) => Appeals.FirstOrDefault(appeal => appeal.EntryId == entryId);

    public static readonly string[] Tabs = ["overview", "shop", "board", "bets", "penalties"];

    public string RoleName(ulong roleId) => Shop.FirstOrDefault(item => item.Role.RoleId == roleId)?.Name ?? "@" + roleId;
}

/// <summary>Settings → Coins: whether coins are on, what activity earns, where penalties go, and the shop's roles.</summary>
public sealed record CoinSettingsPage(ulong GuildId, string GuildName, CoinSettings Settings, IReadOnlyList<ShopItem> Shop,
    IReadOnlyList<(ulong Id, string Name, string Color)> Roles, IReadOnlyList<(ulong Id, string Name)> Channels, bool CanManageRoles, BannerModel? Banner);

public sealed partial class DashboardController
{
    [HttpGet("/coins/{guildId}")]
    public async Task<IActionResult> Coins(ulong guildId, string? tab, string? board)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        bool admin = member.GuildPermissions.Administrator;
        string shown = CoinsPage.Tabs.Contains(tab) && (tab != "penalties" || admin) ? tab! : "overview";
        var mine = (await sender.Send(new GetCoinsQuery(guildId, member.Id), cancel)).Value;
        var (profiles, available) = await memberDirectory.GetMembersAsync(guildId, cancel);
        var names = new MemberNames(profiles, available);
        bool week = board != "all";
        var totals = (await sender.Send(new GetCoinTotalsQuery(guildId, DateTimeOffset.UtcNow.AddDays(-7)), cancel)).Value;
        var ranked = totals.Where(total => names.Get(total.UserId).InServer)
            .OrderByDescending(total => week ? total.Earned : total.Balance).ThenBy(total => total.UserId)
            .Where(total => (week ? total.Earned : total.Balance) > 0).Take(50)
            .Select(total => (names.Get(total.UserId), total)).ToArray();
        var penalties = admin ? (await sender.Send(new GetCoinHistoryQuery(guildId, null, "penalty", 30), cancel)).Value : [];
        var people = admin ? profiles.Values.Where(profile => profile.InServer && !profile.IsBot)
            .OrderBy(profile => profile.DisplayName, StringComparer.CurrentCultureIgnoreCase).ToArray() : [];
        ViewData["NavGuildName"] = GuildName(guildId);
        var appeals = (await coinStore.AppealsAsync(guildId, cancel)).Where(appeal => admin || appeal.UserId == member.Id || appeal.By == member.Id).ToArray();
        return View("Coins", new CoinsPage(guildId, GuildName(guildId), admin, shown, mine, ShopItems(guildId, mine.Shop), ranked, week, penalties, names,
            people, CoinsBanner(), member.Id) { Appeals = appeals });
    }

    /// <summary>Rents a shop role: the first hour is paid now, the role is given at once.</summary>
    [HttpPost("/coins/{guildId}/rent")]
    public async Task<IActionResult> RentRole(ulong guildId, ulong roleId, [FromServices] CoinRoles roles)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var rented = await sender.Send(new RentRoleCommand(guildId, member.Id, roleId), HttpContext.RequestAborted);
        if (rented.IsFailure)
            return CoinsBack(guildId, "shop", "error", text.Message(rented.Error.Description).Value);
        if (!await roles.GiveAsync(rented.Value))
        {
            // HappyMix couldn't give the role: the rental ends and the hour is given back.
            await sender.Send(new StopRentalCommand(guildId, member.Id, rented.Value.Id), HttpContext.RequestAborted);
            await coinStore.AddAsync(guildId, member.Id, rented.Value.PricePerHour, "rent", rented.Value.RoleId.ToString(System.Globalization.CultureInfo.InvariantCulture), null, DateTimeOffset.UtcNow, true, HttpContext.RequestAborted);
            return CoinsBack(guildId, "shop", "error", text["Coins_CantGive"].Value);
        }
        return CoinsBack(guildId, "shop", "success", text["Coins_Rented", ShopItems(guildId, [new ShopRole(roleId, 0)])[0].Name].Value);
    }

    [HttpPost("/coins/{guildId}/rentals/{rentalId}/stop")]
    public async Task<IActionResult> StopRental(ulong guildId, long rentalId, [FromServices] CoinRoles roles)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var stopped = await sender.Send(new StopRentalCommand(guildId, member.Id, rentalId), HttpContext.RequestAborted);
        if (stopped.IsFailure)
            return CoinsBack(guildId, "shop", "error", text.Message(stopped.Error.Description).Value);
        await roles.TakeAsync(stopped.Value);
        return CoinsBack(guildId, "shop", "success", text["Coins_Stopped"].Value);
    }

    /// <summary>
    /// Appeals one of my penalties: the administrators (not me, not whoever gave it) get a "fair or wrong" vote, and the
    /// penalty channel hears about it.
    /// </summary>
    [HttpPost("/coins/{guildId}/appeal")]
    public async Task<IActionResult> Appeal(ulong guildId, long entryId, [FromServices] CoinRoles roles, [FromServices] DashboardNotices notices,
        [FromServices] PollMessages pollMessages)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var cancel = HttpContext.RequestAborted;
        var admins = discord.GetGuild(guildId)?.Users.Where(user => !user.IsBot && user.GuildPermissions.Administrator).Select(user => user.Id).ToArray() ?? [];
        var entry = await coinStore.EntryAsync(guildId, entryId, cancel);
        var (profiles, _) = await memberDirectory.GetMembersAsync(guildId, cancel);
        string Name(ulong id) => profiles.TryGetValue(id, out var profile) ? profile.DisplayName : id.ToString(System.Globalization.CultureInfo.InvariantCulture);
        string language = roles.Language;
        string question = entry is null ? "" : NotificationText.Get(language, "Coins_AppealQuestion", Name(member.Id), -entry.Amount,
            entry.By is { } by ? Name(by) : "—", entry.Note ?? "");
        var settings = await coinStore.GetSettingsAsync(guildId, cancel);
        // The vote itself goes to the penalty channel as a card only the deciding administrators can use.
        var result = await sender.Send(new AppealPenaltyCommand(guildId, member.Id, entryId, admins, question.Length > 300 ? question[..300] : question,
            NotificationText.Get(language, "Coins_AppealFair"), NotificationText.Get(language, "Coins_AppealWrong"),
            settings.PenaltyChannelId == 0 ? null : settings.PenaltyChannelId), cancel);
        if (result.IsFailure)
            return CoinsBack(guildId, "overview", "error", text.Message(result.Error.Description).Value);
        var appeal = result.Value;
        string votes = $"/votes/{guildId}#active";
        await roles.PostAppealAsync(settings, appeal, $"{Request.Scheme}://{Request.Host}{votes}");
        await pollMessages.SyncAsync(appeal.PollId, guildId, cancel);
        var poll = await HttpContext.RequestServices.GetRequiredService<HappyMix.Application.Abstractions.Polls.IPollStore>().GetAsync(guildId, appeal.PollId);
        await notices.AddAsync(guildId, poll?.Audience ?? [], "AppealVote", [Name(member.Id), appeal.Amount.ToString(System.Globalization.CultureInfo.InvariantCulture)], votes, cancel);
        return CoinsBack(guildId, "overview", "success", text["Coins_Appealed", appeal.Amount].Value);
    }

    /// <summary>An administrator's penalty: coins taken with a reason, posted to the server's penalty channel.</summary>
    [HttpPost("/coins/{guildId}/penalty")]
    public async Task<IActionResult> Penalize(ulong guildId, ulong userId, long amount, string? reason, [FromServices] CoinRoles roles)
    {
        if (await GetDiscordMemberAsync(guildId) is not { GuildPermissions.Administrator: true } member)
            return StatusCode(StatusCodes.Status403Forbidden);
        var (profiles, _) = await memberDirectory.GetMembersAsync(guildId, HttpContext.RequestAborted);
        if (!profiles.TryGetValue(userId, out var target) || !target.InServer || target.IsBot)
            return CoinsBack(guildId, "penalties", "error", text["Coins_PickMember"].Value);
        var result = await sender.Send(new PenalizeCommand(guildId, userId, amount, reason ?? "", member.Id), HttpContext.RequestAborted);
        if (result.IsFailure)
            return CoinsBack(guildId, "penalties", "error", text.Message(result.Error.Description).Value);
        var settings = await coinStore.GetSettingsAsync(guildId, HttpContext.RequestAborted);
        // What was really taken: never more than the member had.
        long taken = result.Value.Taken;
        bool posted = await roles.PostPenaltyAsync(settings, userId, taken, reason!.Trim(), member.Id, result.Value.Balance);
        string message = text[posted ? "Coins_PenaltyPosted" : "Coins_PenaltyNotPosted", target.DisplayName, taken].Value;
        if (taken < amount)
            message += " " + text["Coins_PenaltyCapped", amount, taken].Value;
        return CoinsBack(guildId, "penalties", "success", message);
    }

    /// <summary>
    /// A bet on a series that hasn't started: one of the server's esports week, or one of a bracket (read from the
    /// provider, so the teams and start time are its own). Goes back to where the form was (the week or the bracket).
    /// </summary>
    [HttpPost("/esports/{guildId}/bet")]
    public async Task<IActionResult> Bet(ulong guildId, string game, long matchId, long teamId, long amount, string? returnUrl,
        [FromServices] HappyMix.Application.Abstractions.Esports.IEsportsTeamHistory history)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var chosen = EsportsPage.Games.FirstOrDefault(item => item.Slug == game) is { Slug: not null } known ? known : EsportsPage.Games[0];
        string back = $"/esports/{guildId}/{chosen.Slug}";
        string to = returnUrl is { Length: > 0 } && Url.IsLocalUrl(returnUrl) && returnUrl.StartsWith(back, StringComparison.Ordinal) ? returnUrl : back + "#week";
        var week = (await sender.Send(new GetEsportsWeekQuery(guildId, options.Value.TimeZoneId), HttpContext.RequestAborted)).Value;
        if ((week.Matches.FirstOrDefault(match => match.Id == matchId && match.Game == chosen.Game)
             ?? await history.GetMatchAsync(chosen.Game, matchId, HttpContext.RequestAborted)) is not { } series)
        {
            TempData["EsportsBetMessage"] = text["Coins_BetsClosed"].Value;
            TempData["EsportsBetKind"] = "error";
            return Redirect(to);
        }
        var placed = await sender.Send(new PlaceBetCommand(guildId, member.Id, series, teamId, amount), HttpContext.RequestAborted);
        TempData["EsportsBetMessage"] = placed.IsSuccess
            ? text["Coins_BetPlaced", amount, series.Opponents.First(team => team.Id == teamId).Name].Value
            : text.Message(placed.Error.Description).Value;
        TempData["EsportsBetKind"] = placed.IsSuccess ? "success" : "error";
        return Redirect(to);
    }

    [HttpGet("/settings/{guildId}/coins")]
    public async Task<IActionResult> CoinSettings(ulong guildId)
    {
        if (await GetAdministratorAsync(guildId) is not { } guild)
            return await ActivityForbiddenAsync(guildId);
        RememberServer(guildId);
        ViewData["NavGuildName"] = guild.Name;
        var settings = await coinStore.GetSettingsAsync(guildId, HttpContext.RequestAborted);
        var shop = ShopItems(guildId, await coinStore.ShopAsync(guildId, HttpContext.RequestAborted));
        var roles = guild.Roles.Where(role => CoinRoles.CanGive(guild, role)).OrderByDescending(role => role.Position)
            .Select(role => (role.Id, role.Name, Color(role))).ToArray();
        var channels = guild.TextChannels.Where(channel => CanPostAnnouncements(guild, channel)).OrderBy(channel => channel.Position)
            .Select(channel => (channel.Id, "#" + channel.Name)).ToArray();
        var banner = TempData["CoinSettingsMessage"] is string message ? new BannerModel(TempData["CoinSettingsKind"] as string ?? "success", message) : null;
        return View("CoinSettings", new CoinSettingsPage(guildId, guild.Name, settings, shop, roles, channels,
            guild.CurrentUser?.GuildPermissions.ManageRoles == true, banner));
    }

    [HttpPost("/settings/{guildId}/coins")]
    public async Task<IActionResult> SaveCoinSettings(ulong guildId, bool enabled, int voicePerHour, int perMessage, int messagesPerDay, ulong penaltyChannelId)
    {
        if (await GetAdministratorAsync(guildId) is not { } guild)
            return StatusCode(StatusCodes.Status403Forbidden);
        ulong channel = guild.GetTextChannel(penaltyChannelId) is { } chosen && CanPostAnnouncements(guild, chosen) ? penaltyChannelId : 0;
        // The appeal times are only on the new page: they stay as they are.
        var saved = await coinStore.GetSettingsAsync(guildId, HttpContext.RequestAborted);
        await sender.Send(new SaveCoinSettingsCommand(saved with { Enabled = enabled, VoicePerHour = voicePerHour, PerMessage = perMessage, MessagesPerDay = messagesPerDay, PenaltyChannelId = channel }), HttpContext.RequestAborted);
        TempData["CoinSettingsMessage"] = text["Coins_SettingsSaved"].Value;
        return Redirect($"/settings/{guildId}/coins");
    }

    /// <summary>Puts a role in the shop at a price per hour, changes its price, or with 0 takes it out (running rentals end at their next hour).</summary>
    [HttpPost("/settings/{guildId}/coins/shop")]
    public async Task<IActionResult> SaveShopRole(ulong guildId, ulong roleId, int pricePerHour)
    {
        if (await GetAdministratorAsync(guildId) is not { } guild)
            return StatusCode(StatusCodes.Status403Forbidden);
        if (guild.GetRole(roleId) is not { } role || (pricePerHour > 0 && !CoinRoles.CanGive(guild, role)))
        {
            TempData["CoinSettingsMessage"] = text["Coins_CantGive"].Value;
            TempData["CoinSettingsKind"] = "error";
            return Redirect($"/settings/{guildId}/coins#shop");
        }
        await sender.Send(new SetShopRoleCommand(guildId, roleId, pricePerHour), HttpContext.RequestAborted);
        TempData["CoinSettingsMessage"] = text[pricePerHour > 0 ? "Coins_ShopSaved" : "Coins_ShopRemoved", role.Name].Value;
        return Redirect($"/settings/{guildId}/coins#shop");
    }

    private ICoinStore coinStore => HttpContext.RequestServices.GetRequiredService<ICoinStore>();

    private ShopItem[] ShopItems(ulong guildId, IEnumerable<ShopRole> shop)
    {
        var guild = discord.GetGuild(guildId);
        return shop.Select(item => guild?.GetRole(item.RoleId) is { } role
                ? new ShopItem(item, role.Name, Color(role), CoinRoles.CanGive(guild, role))
                : new ShopItem(item, "@" + item.RoleId, "#888", false)).ToArray();
    }

    private static string Color(SocketRole role) => role.Colors.PrimaryColor.RawValue == 0
        ? "#9aa1c4" : "#" + role.Colors.PrimaryColor.RawValue.ToString("x6", System.Globalization.CultureInfo.InvariantCulture);

    private BannerModel? CoinsBanner() =>
        TempData["CoinsMessage"] is string message ? new BannerModel(TempData["CoinsKind"] as string ?? "success", message) : null;

    private RedirectResult CoinsBack(ulong guildId, string tab, string kind, string message)
    {
        TempData["CoinsMessage"] = message;
        TempData["CoinsKind"] = kind;
        return Redirect($"/coins/{guildId}?tab={tab}");
    }
}
