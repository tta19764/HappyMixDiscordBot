namespace HappyMix.Application.Abstractions.Looks;

public enum LookKind { Frame, Badge, Name, Font, Plate, Effect }

/// <summary>
/// Whether members can rent looks for their coins, whether administrators pay, and what a week of each kind costs. The
/// looks themselves are listed in LookCatalog and drawn by the site.
/// </summary>
/// <param name="MovingPictures">Members may put a GIF on their profile. This and its size don't need looks to be on.</param>
public sealed record LookSettings(ulong GuildId, bool Enabled = true, bool AdminsFree = true, int BadgePrice = 40, int NamePrice = 60, int FramePrice = 60,
    int MovingFramePrice = 120, int EffectPrice = 100, int FontPrice = 60, int PlatePrice = 100, bool MovingPictures = true, int PictureMegabytes = 8)
{
    public const int MaxPictureMegabytes = 16;
}

/// <summary>
/// A look with a price of its own (null: the price of its kind), or taken out of the shop. One that is earned has a goal
/// instead (null: the usual one), and can't be earned while hidden.
/// </summary>
public sealed record LookPrice(string LookId, int? Price, bool Hidden, int? Goal = null);

/// <summary>
/// A look someone has. <see cref="PaidUntil"/> is null when it was earned or given for good. At that time it is paid for another
/// week when it <see cref="Renews"/>, and ends when it doesn't or the coins ran out. One of each kind is worn at a time.
/// </summary>
/// <param name="Price">What the last week cost; 0 for administrators who don't pay and for presents.</param>
/// <param name="GivenBy">The administrator who gave it as a present.</param>
public sealed record LookRental(long Id, ulong GuildId, ulong UserId, string LookId, int Price, DateTimeOffset Started, DateTimeOffset? PaidUntil, bool Renews,
    bool Worn, ulong? GivenBy = null);

public enum LookPayment { Paid, TooPoor, AlreadyThere }

/// <summary>Looks people have on a server, and what they cost there.</summary>
public interface ILookStore
{
    Task<LookSettings> GetSettingsAsync(ulong guildId, CancellationToken cancellationToken = default);

    Task SaveSettingsAsync(LookSettings settings, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<LookPrice>> PricesAsync(ulong guildId, CancellationToken cancellationToken = default);

    Task SetPriceAsync(ulong guildId, LookPrice price, CancellationToken cancellationToken = default);

    /// <summary>Looks that haven't ended, of one server or of all.</summary>
    Task<IReadOnlyList<LookRental>> ListAsync(ulong? guildId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Takes the price and adds the look in one step, so neither happens without the other. A worn one takes the place of
    /// <paramref name="sameKind"/>.
    /// </summary>
    Task<LookPayment> AddAsync(LookRental rental, IReadOnlyCollection<string> sameKind, CancellationToken cancellationToken = default);

    /// <summary>Takes the price and moves the paid time to <paramref name="until"/>; false, with nothing changed, when there are too few coins.</summary>
    Task<bool> RenewAsync(LookRental rental, int price, DateTimeOffset until, DateTimeOffset at, CancellationToken cancellationToken = default);

    /// <summary>Changes whether it renews and is worn.</summary>
    Task ChangeAsync(LookRental rental, bool renews, bool worn, IReadOnlyCollection<string> sameKind, CancellationToken cancellationToken = default);

    Task EndAsync(long rentalId, DateTimeOffset at, CancellationToken cancellationToken = default);
}
