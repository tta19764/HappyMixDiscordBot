using System.Globalization;
using Microsoft.Extensions.Localization;

[assembly: System.Resources.NeutralResourcesLanguage("en", System.Resources.UltimateResourceFallbackLocation.Satellite)]

namespace HappyMix.Bot.Web;

/// <summary>Localizes messages supplied by application errors, command metadata and view models.</summary>
public static class DashboardLocalization
{
    private static readonly Dictionary<string, string> MessageKeys = LoadMessageKeys();

    /// <summary>The resource key whose English text is <paramref name="message"/>, or the message itself (which may already be a key).</summary>
    public static string KeyFor(string message) => MessageKeys.GetValueOrDefault(message) ?? message;

    public static LocalizedString Message(this IStringLocalizer localizer, string message, params object[] arguments)
    {
        string key = KeyFor(message);
        return arguments.Length == 0 ? localizer[key] : localizer[key, arguments];
    }

    private static Dictionary<string, string> LoadMessageKeys()
    {
        var english = DashboardText.For(CultureInfo.GetCultureInfo("en"));
        if (english.Count == 0)
            throw new InvalidOperationException("The English dashboard resource catalog is missing.");
        // The new site's texts (App_) never stand in for a message: the old pages keep their own wording.
        return english
            .Where(entry => !entry.Key.StartsWith("App_", StringComparison.Ordinal))
            .OrderBy(entry => entry.Key, StringComparer.Ordinal)
            .GroupBy(entry => entry.Value, StringComparer.Ordinal)
            .ToDictionary(group => group.Key, group => group.First().Key, StringComparer.Ordinal);
    }
}
