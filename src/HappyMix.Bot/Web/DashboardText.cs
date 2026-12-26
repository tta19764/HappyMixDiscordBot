using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Frozen;
using System.Globalization;
using System.Resources;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Localization;

namespace HappyMix.Bot.Web;

/// <summary>
/// The dashboard's texts, kept in one resource file per area under Resources/Web (Common, Settings, Members…) in
/// English, Ukrainian and Russian. Every key is unique across the files, so a lookup needs only the key.
/// </summary>
public static class DashboardText
{
    /// <summary>The area files; a test checks that this list and the files on disk match.</summary>
    public static readonly string[] Areas =
    [
        "App", "Common", "Activity", "Availability", "Barotrauma", "Calendar", "Clips", "Coins", "Esports", "Events", "Features", "Games", "Groups", "Guide", "Home", "Inventory", "Leaderboard",
        "Links", "Logs", "Members", "Messages", "News", "Notifications", "Parcels", "Places", "Polls", "Profile", "Roles", "Settings", "Soundpad", "Stats", "Streaks", "Watch"
    ];

    private static readonly ResourceManager[] Managers = Areas
        .Select(area => new ResourceManager($"HappyMix.Bot.Resources.Web.{area}", typeof(DashboardResources).Assembly))
        .ToArray();

    private static readonly ConcurrentDictionary<string, FrozenDictionary<string, string>> Catalogs = new(StringComparer.Ordinal);

    /// <summary>Every text in <paramref name="culture"/>, with English filling any gap.</summary>
    public static FrozenDictionary<string, string> For(CultureInfo culture) => Catalogs.GetOrAdd(culture.Name, _ => Load(culture));

    public static string? Find(string key, CultureInfo culture) => For(culture).GetValueOrDefault(key);

    /// <summary>Area and key of every text in one language, as the files hold them, without English filling gaps.</summary>
    public static IEnumerable<(string Area, string Key, string Value)> Entries(CultureInfo culture)
    {
        for (int index = 0; index < Areas.Length; index++)
            if (Managers[index].GetResourceSet(culture, true, false) is { } set)
                foreach (DictionaryEntry entry in set)
                    yield return (Areas[index], (string)entry.Key, (string)entry.Value!);
    }

    /// <summary>Adds the dashboard's <see cref="IStringLocalizer{DashboardResources}"/> that reads all area files.</summary>
    public static IServiceCollection AddDashboardText(this IServiceCollection services)
    {
        services.AddLocalization(options => options.ResourcesPath = "Resources");
        services.AddSingleton<IStringLocalizer<DashboardResources>, DashboardStringLocalizer>();
        return services;
    }

    private static FrozenDictionary<string, string> Load(CultureInfo culture)
    {
        var chain = new List<CultureInfo>();
        for (var item = culture; item.Name.Length > 0; item = item.Parent)
            chain.Add(item);
        if (!chain.Any(item => item.Name == "en"))
            chain.Add(CultureInfo.GetCultureInfo("en"));
        var texts = new Dictionary<string, string>(StringComparer.Ordinal);
        // The most general language first, so the asked-for one overwrites it.
        foreach (var item in Enumerable.Reverse(chain))
            foreach (var (_, key, value) in Entries(item))
                texts[key] = value;
        return texts.ToFrozenDictionary(StringComparer.Ordinal);
    }
}

/// <summary>Looks texts up across all the dashboard's area files in the current UI language.</summary>
public sealed class DashboardStringLocalizer : IStringLocalizer<DashboardResources>
{
    public LocalizedString this[string name]
    {
        get
        {
            string? value = DashboardText.Find(name, CultureInfo.CurrentUICulture);
            return new LocalizedString(name, value ?? name, value is null, "Resources/Web");
        }
    }

    public LocalizedString this[string name, params object[] arguments]
    {
        get
        {
            var text = this[name];
            return new LocalizedString(name, string.Format(CultureInfo.CurrentCulture, text.Value, arguments), text.ResourceNotFound, text.SearchedLocation);
        }
    }

    public IEnumerable<LocalizedString> GetAllStrings(bool includeParentCultures) =>
        DashboardText.For(CultureInfo.CurrentUICulture).Select(entry => new LocalizedString(entry.Key, entry.Value));
}
