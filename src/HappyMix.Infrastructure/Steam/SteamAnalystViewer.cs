using HappyMix.Application.Abstractions.Inventory;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace HappyMix.Infrastructure.Steam;

public sealed class SteamAnalystOptions
{
    public const string SectionName = "SteamAnalyst";

    /// <summary>The public 3D embed key (pk_3d_…), which works only on the domains it was made for. Everyone who opens a frame can read it.</summary>
    public string EmbedKey { get; init; } = "";

    /// <summary>Shows the viewer without a key: with a demo mark and 100 views a day.</summary>
    public bool Demo { get; init; }
}

/// <summary>SteamAnalyst's viewer. The certificate tells it the float, the pattern, the stickers and the charm.</summary>
internal sealed partial class SteamAnalystViewer : ISkinViewer
{
    private const string PublicKey = "pk_3d_";
    private readonly string? end;

    public SteamAnalystViewer(IOptions<SteamAnalystOptions> options, ILogger<SteamAnalystViewer> logger)
    {
        string key = options.Value.EmbedKey.Trim();
        // Their other keys are secret and must never get into a page.
        if (key.StartsWith(PublicKey, StringComparison.Ordinal))
            end = $"&key={Uri.EscapeDataString(key)}";
        else
        {
            end = options.Value.Demo ? "" : null;
            if (key.Length > 0)
                LogWrongKey(logger);
        }
    }

    public string? Url(string certificate) => end is null ? null : $"https://www.steamanalyst.com/embed/3d?c={Uri.EscapeDataString(certificate)}{end}";

    [LoggerMessage(Level = LogLevel.Warning, Message = "SteamAnalyst:EmbedKey isn't a public 3D embed key (pk_3d_...), so it isn't used")]
    private static partial void LogWrongKey(ILogger logger);
}
