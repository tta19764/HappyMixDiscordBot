namespace HappyMix.Application.Abstractions.Notifications;

/// <summary>Something to show on phones. <see cref="Audience"/>, <see cref="Kind"/>, <see cref="Args"/> and <see cref="Url"/> are those of a <see cref="DashboardNotice"/>.</summary>
/// <param name="Except">Whoever did it doesn't need to hear about it.</param>
/// <param name="Told">Who gets a Discord message about it: their phones stay silent unless they want both.</param>
public sealed record PhonePush(ulong GuildId, ulong Audience, string Kind, IReadOnlyList<string> Args, string? Url, IReadOnlyCollection<ulong>? Except = null,
    IReadOnlyCollection<ulong>? Told = null);

/// <summary>Shows notices on the phones that asked for them. Best effort, and never slows down the one who caused the notice.</summary>
public interface IPhonePushes
{
    /// <summary>Whether this deployment has a Firebase key. Without one the app doesn't offer notifications.</summary>
    bool Available { get; }

    void Send(PhonePush push);
}

/// <summary>A phone that shows notifications.</summary>
/// <param name="Address">Where Firebase finds the app on this phone.</param>
/// <param name="Language">en, uk or ru, as chosen in the app.</param>
public sealed record PushPhone(string Address, ulong UserId, string Language, PushChoices Choices);

/// <summary>The phones' addresses, each kept with the sign-in it belongs to and gone with it.</summary>
public interface IPhonePushStore
{
    /// <summary>Saves or changes the address of one sign-in. A phone belongs to whoever signed in on it last.</summary>
    Task SetAsync(string tokenHash, string address, string language, CancellationToken cancellationToken = default);

    Task<bool> HasAsync(string tokenHash, CancellationToken cancellationToken = default);

    /// <summary>What a person chose, for all their phones. It outlives the sign-in.</summary>
    Task<PushChoices> GetChoicesAsync(ulong userId, CancellationToken cancellationToken = default);

    Task SaveChoicesAsync(ulong userId, PushChoices choices, CancellationToken cancellationToken = default);

    Task RemoveAsync(string tokenHash, CancellationToken cancellationToken = default);

    /// <summary>Forgets an address that Firebase no longer knows.</summary>
    Task ForgetAsync(string address, CancellationToken cancellationToken = default);

    /// <summary>One person's phones, or everyone's, whose sign-in was used since <paramref name="usedSince"/>.</summary>
    Task<IReadOnlyList<PushPhone>> ListAsync(ulong? userId, DateTimeOffset usedSince, CancellationToken cancellationToken = default);
}
