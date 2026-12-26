using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Looks;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Activity;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Looks;

/// <summary>What a look can be earned by: weekly titles (any, or of one kind) and what a member did on the server in all.</summary>
public enum LookFeat { VoiceTitles, MessagesTitles, GamesTitles, DotaTitles, Titles, VoiceHours, Messages, GameHours, CoinsEarned, BetsWon }

/// <param name="Moving">Moving frames have a price of their own.</param>
/// <param name="Feat">Set for a look that isn't rented but earned for good.</param>
/// <param name="Goal">How much of the feat it usually takes.</param>
public sealed record Look(string Id, LookKind Kind, bool Moving = false, LookFeat? Feat = null, int Goal = 0);

/// <summary>Every look there is. The site draws them by id (src/looks), in the same order.</summary>
public static class LookCatalog
{
    public static readonly IReadOnlyList<Look> All =
    [
        new("frame-gold", LookKind.Frame), new("frame-laurel", LookKind.Frame), new("frame-pixel", LookKind.Frame), new("frame-stitch", LookKind.Frame),
        new("frame-glow", LookKind.Frame, true), new("frame-spectrum", LookKind.Frame, true), new("frame-fire", LookKind.Frame, true), new("frame-blaze", LookKind.Frame, true),
        new("frame-orbit", LookKind.Frame, true),
        new("frame-ice", LookKind.Frame), new("frame-thorns", LookKind.Frame), new("frame-neon", LookKind.Frame, true), new("frame-runes", LookKind.Frame, true),
        new("badge-crown", LookKind.Badge), new("badge-star", LookKind.Badge), new("badge-flame", LookKind.Badge), new("badge-bolt", LookKind.Badge),
        new("badge-heart", LookKind.Badge), new("badge-gem", LookKind.Badge), new("badge-moon", LookKind.Badge), new("badge-skull", LookKind.Badge),
        new("badge-paw", LookKind.Badge), new("badge-clover", LookKind.Badge),
        new("badge-sword", LookKind.Badge), new("badge-anchor", LookKind.Badge), new("badge-target", LookKind.Badge), new("badge-pickaxe", LookKind.Badge),
        new("badge-potion", LookKind.Badge), new("badge-ghost", LookKind.Badge),
        new("name-sunset", LookKind.Name), new("name-ocean", LookKind.Name), new("name-orchid", LookKind.Name), new("name-meadow", LookKind.Name), new("name-shine", LookKind.Name),
        new("name-candy", LookKind.Name), new("name-frost", LookKind.Name), new("name-spectrum", LookKind.Name),
        new("font-mono", LookKind.Font), new("font-serif", LookKind.Font), new("font-hand", LookKind.Font), new("font-caps", LookKind.Font),
        new("font-slant", LookKind.Font), new("font-wide", LookKind.Font),
        new("plate-aurora", LookKind.Plate), new("plate-ember", LookKind.Plate), new("plate-tide", LookKind.Plate), new("plate-gold", LookKind.Plate),
        new("plate-night", LookKind.Plate), new("plate-neon", LookKind.Plate),
        new("plate-sakura", LookKind.Plate), new("plate-forest", LookKind.Plate), new("plate-storm", LookKind.Plate),
        new("effect-snow", LookKind.Effect), new("effect-stars", LookKind.Effect), new("effect-embers", LookKind.Effect), new("effect-grid", LookKind.Effect),
        new("effect-waves", LookKind.Effect),
        new("effect-rain", LookKind.Effect), new("effect-bubbles", LookKind.Effect), new("effect-leaves", LookKind.Effect), new("effect-fireflies", LookKind.Effect),
        new("effect-confetti", LookKind.Effect),
        new("frame-electric", LookKind.Frame, true), new("frame-galaxy", LookKind.Frame, true), new("frame-sakura", LookKind.Frame), new("frame-gears", LookKind.Frame, true),
        new("frame-headset", LookKind.Frame, true), new("frame-cat", LookKind.Frame, true), new("frame-wings", LookKind.Frame, true), new("frame-garland", LookKind.Frame, true),
        new("frame-slime", LookKind.Frame, true), new("frame-moon", LookKind.Frame),
        new("badge-rocket", LookKind.Badge), new("badge-cat", LookKind.Badge), new("badge-coffee", LookKind.Badge), new("badge-note", LookKind.Badge),
        new("badge-snowflake", LookKind.Badge), new("badge-sun", LookKind.Badge), new("badge-bomb", LookKind.Badge), new("badge-planet", LookKind.Badge),
        new("name-aurora", LookKind.Name), new("name-rose", LookKind.Name), new("name-lava", LookKind.Name), new("name-neon", LookKind.Name),
        new("plate-lava", LookKind.Plate), new("plate-frost", LookKind.Plate), new("plate-galaxy", LookKind.Plate), new("plate-circuit", LookKind.Plate),
        new("plate-clouds", LookKind.Plate), new("plate-hearts", LookKind.Plate),
        new("effect-petals", LookKind.Effect), new("effect-lanterns", LookKind.Effect), new("effect-fireworks", LookKind.Effect), new("effect-aurora", LookKind.Effect),
        new("effect-hearts", LookKind.Effect), new("effect-butterflies", LookKind.Effect), new("effect-fish", LookKind.Effect), new("effect-code", LookKind.Effect),
        new("effect-notes", LookKind.Effect), new("effect-thunder", LookKind.Effect),
        new("badge-mic", LookKind.Badge, false, LookFeat.VoiceTitles, 1), new("badge-chat", LookKind.Badge, false, LookFeat.MessagesTitles, 1),
        new("badge-pad", LookKind.Badge, false, LookFeat.GamesTitles, 1), new("badge-shield", LookKind.Badge, false, LookFeat.DotaTitles, 1),
        new("badge-quill", LookKind.Badge, false, LookFeat.Messages, 5000), new("badge-dice", LookKind.Badge, false, LookFeat.BetsWon, 10),
        new("frame-champion", LookKind.Frame, true, LookFeat.Titles, 5), new("frame-sound", LookKind.Frame, true, LookFeat.VoiceHours, 100),
        new("name-legend", LookKind.Name, false, LookFeat.GameHours, 500), new("effect-coins", LookKind.Effect, false, LookFeat.CoinsEarned, 10_000)
    ];

    public static Look? Find(string id) => All.FirstOrDefault(look => look.Id == id);

    public static string[] SameKind(Look look) => All.Where(other => other.Kind == look.Kind).Select(other => other.Id).ToArray();
}

public static class LookRules
{
    public const int MaxGiftDays = 365, MaxGoal = 1_000_000;
    public static readonly TimeSpan Week = TimeSpan.FromDays(7);

    public static int Goal(Look look, IEnumerable<LookPrice> prices) => prices.FirstOrDefault(price => price.LookId == look.Id)?.Goal ?? look.Goal;

    /// <summary>What a week costs, without the administrators' exception.</summary>
    public static int Price(Look look, LookSettings settings, IEnumerable<LookPrice> prices) => prices.FirstOrDefault(price => price.LookId == look.Id)?.Price ?? look switch
    {
        { Kind: LookKind.Badge } => settings.BadgePrice,
        { Kind: LookKind.Name } => settings.NamePrice,
        { Kind: LookKind.Font } => settings.FontPrice,
        { Kind: LookKind.Plate } => settings.PlatePrice,
        { Kind: LookKind.Effect } => settings.EffectPrice,
        { Moving: true } => settings.MovingFramePrice,
        _ => settings.FramePrice
    };
}

/// <param name="Price">For this member; 0 when they don't pay.</param>
/// <param name="Mine">Null when they don't have it.</param>
/// <param name="Earned">For a look that is earned: how far they are.</param>
public sealed record LookOffer(Look Look, int Price, LookRental? Mine, LookProgress? Earned = null);

public sealed record LookProgress(LookFeat Feat, long Done, int Goal);

/// <param name="Free">The member doesn't pay, as an administrator.</param>
public sealed record LooksOverview(bool Enabled, bool Free, long Balance, IReadOnlyList<LookOffer> Offers);

/// <summary>What a member can rent or has. Hidden looks are there only for those who have them.</summary>
public sealed record GetLooksQuery(ulong GuildId, ulong UserId, bool Administrator) : IQuery<LooksOverview>;

/// <summary>What everyone wears now, by member. Empty while looks or coins are off.</summary>
public sealed record GetWornLooksQuery(ulong GuildId) : IQuery<IReadOnlyDictionary<ulong, IReadOnlyList<Look>>>;

/// <summary>Rents a look for a week and puts it on.</summary>
public sealed record RentLookCommand(ulong GuildId, ulong UserId, bool Administrator, string LookId) : ICommand;

/// <summary>Turns renewing on or off, and puts one's look on or takes it off.</summary>
public sealed record ChangeLookCommand(ulong GuildId, ulong UserId, long RentalId, bool Renews, bool Worn) : ICommand;

/// <param name="Days">Null: for good.</param>
public sealed record GiveLookCommand(ulong GuildId, ulong UserId, string LookId, int? Days, ulong By) : ICommand;

/// <summary>Takes back a present.</summary>
public sealed record TakeLookBackCommand(ulong GuildId, long RentalId) : ICommand;

public sealed record SetLookPriceCommand(ulong GuildId, LookPrice Price) : ICommand;

/// <summary>Gives <paramref name="Members"/> the looks they have earned by now. They aren't put on. Returns the new ones.</summary>
public sealed record AwardLooksCommand(ulong GuildId, IReadOnlyCollection<ulong> Members) : ICommand<IReadOnlyList<LookRental>>;

/// <summary>Pays looks whose week is over for another one, or ends them. Returns those that ended.</summary>
public sealed record ChargeLooksCommand(Func<ulong, ulong, bool> IsAdministrator) : ICommand<IReadOnlyList<LookRental>>;

internal sealed class LookHandlers(ILookStore looks, ICoinStore coins, IClock clock, IActivityStore activity, ILeaderboardStore leaderboard) :
    IQueryHandler<GetLooksQuery, LooksOverview>, IQueryHandler<GetWornLooksQuery, IReadOnlyDictionary<ulong, IReadOnlyList<Look>>>,
    ICommandHandler<RentLookCommand>, ICommandHandler<ChangeLookCommand>, ICommandHandler<GiveLookCommand>, ICommandHandler<TakeLookBackCommand>,
    ICommandHandler<SetLookPriceCommand>, ICommandHandler<AwardLooksCommand, IReadOnlyList<LookRental>>, ICommandHandler<ChargeLooksCommand, IReadOnlyList<LookRental>>
{
    private static readonly ErrorDescriptor Off = new("Looks.Off", "App_Looks_Off");
    private static readonly ErrorDescriptor NotThere = new("Looks.NotThere", "App_Looks_NotThere");
    private static readonly ErrorDescriptor Already = new("Looks.Already", "App_Looks_Already");
    private static readonly ErrorDescriptor TooPoor = new("Looks.TooPoor", "App_Looks_TooPoor");
    private static readonly ErrorDescriptor Ended = new("Looks.Ended", "App_Looks_Ended");

    public async Task<Result<LooksOverview>> Handle(GetLooksQuery query, CancellationToken cancellationToken)
    {
        var settings = await looks.GetSettingsAsync(query.GuildId, cancellationToken);
        var prices = await looks.PricesAsync(query.GuildId, cancellationToken);
        var mine = (await looks.ListAsync(query.GuildId, cancellationToken)).Where(rental => rental.UserId == query.UserId).ToDictionary(rental => rental.LookId);
        bool free = query.Administrator && settings.AdminsFree;
        var done = await DoneAsync(query.GuildId, [query.UserId], cancellationToken);
        return Result.Success(new LooksOverview(await EnabledAsync(settings, cancellationToken), free, await coins.BalanceAsync(query.GuildId, query.UserId, cancellationToken),
            LookCatalog.All.Where(look => mine.ContainsKey(look.Id) || !Hidden(look.Id, prices))
                .Select(look => new LookOffer(look, free || look.Feat is not null ? 0 : LookRules.Price(look, settings, prices), mine.GetValueOrDefault(look.Id),
                    look.Feat is { } feat ? new LookProgress(feat, done(query.UserId, feat), LookRules.Goal(look, prices)) : null)).ToArray()));
    }

    public async Task<Result<IReadOnlyDictionary<ulong, IReadOnlyList<Look>>>> Handle(GetWornLooksQuery query, CancellationToken cancellationToken)
    {
        var worn = await EnabledAsync(await looks.GetSettingsAsync(query.GuildId, cancellationToken), cancellationToken)
            ? await looks.ListAsync(query.GuildId, cancellationToken) : [];
        return Result.Success<IReadOnlyDictionary<ulong, IReadOnlyList<Look>>>(worn.Where(rental => rental.Worn).GroupBy(rental => rental.UserId)
            .ToDictionary(group => group.Key, IReadOnlyList<Look> (group) => group.Select(rental => LookCatalog.Find(rental.LookId)).OfType<Look>().ToArray()));
    }

    public async Task<Result> Handle(RentLookCommand command, CancellationToken cancellationToken)
    {
        var settings = await looks.GetSettingsAsync(command.GuildId, cancellationToken);
        if (!await EnabledAsync(settings, cancellationToken))
            return Result.Failure(Off);
        var prices = await looks.PricesAsync(command.GuildId, cancellationToken);
        if (LookCatalog.Find(command.LookId) is not { Feat: null } look || Hidden(look.Id, prices))
            return Result.Failure(NotThere);
        int price = command.Administrator && settings.AdminsFree ? 0 : LookRules.Price(look, settings, prices);
        var now = clock.UtcNow;
        return await looks.AddAsync(new LookRental(0, command.GuildId, command.UserId, look.Id, price, now, now + LookRules.Week, true, true), LookCatalog.SameKind(look),
            cancellationToken) switch
        {
            LookPayment.Paid => Result.Success(),
            LookPayment.TooPoor => Result.Failure(TooPoor),
            _ => Result.Failure(Already)
        };
    }

    public async Task<Result> Handle(ChangeLookCommand command, CancellationToken cancellationToken)
    {
        if ((await looks.ListAsync(command.GuildId, cancellationToken)).FirstOrDefault(rental => rental.Id == command.RentalId && rental.UserId == command.UserId) is not { } rental)
            return Result.Failure(Ended);
        // A present never starts to cost coins.
        await looks.ChangeAsync(rental, command.Renews && rental.GivenBy is null, command.Worn,
            LookCatalog.Find(rental.LookId) is { } look ? LookCatalog.SameKind(look) : [], cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(GiveLookCommand command, CancellationToken cancellationToken)
    {
        if (LookCatalog.Find(command.LookId) is not { } look)
            return Result.Failure(NotThere);
        var now = clock.UtcNow;
        var gift = new LookRental(0, command.GuildId, command.UserId, look.Id, 0, now, command.Days is { } days ? now.AddDays(days) : null, false, true, command.By);
        return await looks.AddAsync(gift, LookCatalog.SameKind(look), cancellationToken) == LookPayment.Paid ? Result.Success()
            : Result.Failure(new ErrorDescriptor("Looks.HasIt", "App_Looks_HasIt"));
    }

    public async Task<Result> Handle(TakeLookBackCommand command, CancellationToken cancellationToken)
    {
        if ((await looks.ListAsync(command.GuildId, cancellationToken)).FirstOrDefault(rental => rental.Id == command.RentalId && rental.GivenBy is not null) is not { } gift)
            return Result.Failure(Ended);
        await looks.EndAsync(gift.Id, clock.UtcNow, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(SetLookPriceCommand command, CancellationToken cancellationToken)
    {
        if (LookCatalog.Find(command.Price.LookId) is null)
            return Result.Failure(NotThere);
        await looks.SetPriceAsync(command.GuildId, command.Price, cancellationToken);
        return Result.Success();
    }

    public async Task<Result<IReadOnlyList<LookRental>>> Handle(AwardLooksCommand command, CancellationToken cancellationToken)
    {
        if (!await EnabledAsync(await looks.GetSettingsAsync(command.GuildId, cancellationToken), cancellationToken))
            return Result.Success<IReadOnlyList<LookRental>>([]);
        var prices = await looks.PricesAsync(command.GuildId, cancellationToken);
        var had = (await looks.ListAsync(command.GuildId, cancellationToken)).Select(rental => (rental.UserId, rental.LookId)).ToHashSet();
        var done = await DoneAsync(command.GuildId, command.Members, cancellationToken);
        var given = new List<LookRental>();
        foreach (var look in LookCatalog.All.Where(look => look.Feat is not null && !Hidden(look.Id, prices)))
            foreach (ulong member in command.Members.Where(member => !had.Contains((member, look.Id)) && done(member, look.Feat!.Value) >= LookRules.Goal(look, prices)))
            {
                var earned = new LookRental(0, command.GuildId, member, look.Id, 0, clock.UtcNow, null, false, false);
                if (await looks.AddAsync(earned, [], cancellationToken) == LookPayment.Paid)
                    given.Add(earned);
            }
        return Result.Success<IReadOnlyList<LookRental>>(given);
    }

    /// <summary>How much of each feat these members have done, in all the time the bot has counted.</summary>
    private async Task<Func<ulong, LookFeat, long>> DoneAsync(ulong guildId, IReadOnlyCollection<ulong> members, CancellationToken cancellationToken)
    {
        var active = (await activity.MembersAsync(guildId, null, cancellationToken)).ToDictionary(total => total.Id);
        var played = (await leaderboard.GameTimeAsync(members, null, cancellationToken)).ToDictionary(time => time.UserId, time => time.Seconds);
        var earned = (await coins.TotalsAsync(guildId, DateTimeOffset.UnixEpoch, cancellationToken)).ToDictionary(total => total.UserId, total => total.Earned);
        var won = await coins.BetsWonAsync(guildId, cancellationToken);
        var titles = (await leaderboard.TitlesAsync(guildId, null, cancellationToken)).ToLookup(title => title.UserId, title => title.Kind);
        return (member, feat) => feat switch
        {
            LookFeat.VoiceTitles => Titles(member, LeaderboardKind.Voice),
            LookFeat.MessagesTitles => Titles(member, LeaderboardKind.Messages),
            LookFeat.GamesTitles => Titles(member, LeaderboardKind.Games),
            LookFeat.DotaTitles => Titles(member, LeaderboardKind.DotaWinrate),
            LookFeat.Titles => titles[member].Count(),
            // Like coins and titles: only time with the mic on.
            LookFeat.VoiceHours => active.TryGetValue(member, out var voice) ? Math.Max(0, voice.VoiceSeconds - voice.MutedSeconds) / 3600 : 0,
            LookFeat.Messages => active.TryGetValue(member, out var wrote) ? wrote.Messages : 0,
            LookFeat.GameHours => played.GetValueOrDefault(member) / 3600,
            LookFeat.CoinsEarned => earned.GetValueOrDefault(member),
            LookFeat.BetsWon => won.GetValueOrDefault(member),
            _ => 0
        };

        long Titles(ulong member, LeaderboardKind kind) => titles[member].Count(title => title == kind.ToString());
    }

    public async Task<Result<IReadOnlyList<LookRental>>> Handle(ChargeLooksCommand command, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var ended = new List<LookRental>();
        foreach (var server in (await looks.ListAsync(null, cancellationToken)).Where(rental => rental.PaidUntil <= now).GroupBy(rental => rental.GuildId))
        {
            var settings = await looks.GetSettingsAsync(server.Key, cancellationToken);
            var prices = await looks.PricesAsync(server.Key, cancellationToken);
            bool enabled = await EnabledAsync(settings, cancellationToken);
            foreach (var rental in server)
            {
                if (enabled && rental.Renews && LookCatalog.Find(rental.LookId) is { } look && !Hidden(look.Id, prices))
                {
                    int price = settings.AdminsFree && command.IsAdministrator(rental.GuildId, rental.UserId) ? 0 : LookRules.Price(look, settings, prices);
                    // One that was free doesn't start to cost coins on its own. After a long pause the week starts now.
                    var until = rental.PaidUntil!.Value + LookRules.Week;
                    if ((rental.Price > 0 || price == 0) && await looks.RenewAsync(rental, price, until > now ? until : now + LookRules.Week, now, cancellationToken))
                        continue;
                }
                await looks.EndAsync(rental.Id, now, cancellationToken);
                ended.Add(rental);
            }
        }
        return Result.Success<IReadOnlyList<LookRental>>(ended);
    }

    private static bool Hidden(string look, IEnumerable<LookPrice> prices) => prices.Any(price => price.LookId == look && price.Hidden);

    private async Task<bool> EnabledAsync(LookSettings settings, CancellationToken cancellationToken) =>
        settings.Enabled && (await coins.GetSettingsAsync(settings.GuildId, cancellationToken)).Enabled;
}
