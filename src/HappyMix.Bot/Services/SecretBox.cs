using System.Security.Cryptography;
using HappyMix.Application.Abstractions.Parcels;
using Microsoft.AspNetCore.DataProtection;

namespace HappyMix.Bot.Services;

/// <summary>Encrypts with the same key ring as the dashboard's sign-in cookies (<c>Dashboard:KeyDirectory</c>).</summary>
internal sealed class SecretBox(IDataProtectionProvider provider) : ISecretBox
{
    private readonly IDataProtector protector = provider.CreateProtector("HappyMix.Parcels.v1");

    public string Protect(string secret) => protector.Protect(secret);

    public string? Reveal(string? box)
    {
        if (string.IsNullOrEmpty(box))
            return null;
        try
        {
            return protector.Unprotect(box);
        }
        catch (CryptographicException)
        {
            // The key ring was replaced: the member has to enter it again.
            return null;
        }
    }
}
