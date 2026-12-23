namespace HappyMix.Application.Abstractions.Profiles;

/// <summary>Someone signed in to the phone app. The token itself is never saved, only its hash.</summary>
public sealed record PhoneSignIn(string TokenHash, ulong UserId, DateTimeOffset CreatedAt, DateTimeOffset UsedAt);

public interface IPhoneSignInStore
{
    Task<PhoneSignIn?> GetAsync(string tokenHash, CancellationToken cancellationToken = default);

    /// <summary>Saves a new sign-in and forgets the ones not used since <paramref name="forgetBefore"/>.</summary>
    Task AddAsync(PhoneSignIn signIn, DateTimeOffset forgetBefore, CancellationToken cancellationToken = default);

    Task SetUsedAsync(string tokenHash, DateTimeOffset usedAt, CancellationToken cancellationToken = default);

    Task RemoveAsync(string tokenHash, CancellationToken cancellationToken = default);
}
