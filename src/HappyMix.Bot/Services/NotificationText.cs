using System.Globalization;
using HappyMix.Bot.Web;

namespace HappyMix.Bot.Services;

internal static class NotificationText
{
    /// <summary>A language's own name.</summary>
    public static string LanguageName(string code) => code switch { "uk" => "Українська", "ru" => "Русский", _ => "English" };

    /// <summary>The resource key for an application message (English text or a key).</summary>
    public static string KeyFor(string message) => DashboardLocalization.KeyFor(message);

    /// <summary>A text with its {0} places left to fill, for code that fills them later.</summary>
    public static string Template(string language, string key) =>
        DashboardText.Find(key, CultureInfo.GetCultureInfo(language is "uk" or "ru" ? language : "en")) ?? key;

    public static string Get(string language, string key, params object[] values)
    {
        var culture = CultureInfo.GetCultureInfo(language is "uk" or "ru" ? language : "en");
        return string.Format(culture, DashboardText.Find(key, culture) ?? key, values);
    }
}
