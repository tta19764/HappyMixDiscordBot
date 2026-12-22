using System.Globalization;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Domain.Esports;

namespace HappyMix.Application.Settings;

/// <summary>
/// The settings each esports game has. Lists are text: "default" follows the deployment, empty is none, and otherwise items
/// with commas (team names: one "NAVI=3216" a line).
/// </summary>
internal static class EsportsGameSettings
{
    public const string Default = "default";
    private const int MaxNames = 200;

    public static IEnumerable<ServerSettings.Definition> For(string section, Esport game)
    {
        bool cs = game == Esport.CounterStrike2;
        GameSetup Setup(ServerSettings.Saved saved) => cs ? saved.Setup.CounterStrike2 : saved.Setup.Dota2;
        StreamDiscoveryPreferences? SavedDiscovery(ServerSettings.Saved saved) => cs ? saved.Esports.CounterStrikeDiscovery : saved.Esports.Dota2Discovery;
        // While the community's lists are followed, the server's own lists stay saved, so switching back brings them back.
        StreamDiscoveryPreferences Discovery(ServerSettings.Saved saved)
        {
            var shared = saved.Setup.Community.Discovery();
            return SavedDiscovery(saved) switch
            {
                null => shared,
                { Languages: "", Countries: "", Tags: "" } own => own with { Languages = shared.Languages, Countries = shared.Countries, Tags = shared.Tags },
                var own => own
            };
        }
        ServerSettings.Definition Streams(string key, SettingKind kind, Func<StreamDiscoveryPreferences, string> read,
            Func<StreamDiscoveryPreferences, string, StreamDiscoveryPreferences> write, string? parent) =>
            new($"{section}.{key}", kind, saved => read(Discovery(saved)), (saved, value) => saved.With(saved.Esports.WithDiscovery(game, write(Discovery(saved), value))))
            {
                Parent = parent is null ? null : $"{section}.{parent}",
                Max = kind == SettingKind.Words ? StreamDiscoveryPreferences.MaxItems : null
            };

        yield return new($"{section}.channel", SettingKind.Channel, saved => ServerSettings.Channel(saved.Esports.ChannelFor(game)), (saved, value) =>
            saved.With(cs ? saved.Esports with { CounterStrikeChannelId = ServerSettings.Id(value) } : saved.Esports with { Dota2ChannelId = ServerSettings.Id(value) }));
        yield return new($"{section}.language", SettingKind.Choice, saved => CommunityDefaults.Normalize(cs ? saved.Esports.CounterStrikeLanguage : saved.Esports.Dota2Language) ?? "",
            (saved, value) => saved.With(saved.Esports.WithLanguage(game, CommunityDefaults.Normalize(value))))
            { Choices = ["", "en", "uk", "ru"], Inherited = saved => saved.Setup.Community.LanguageCode };
        yield return new($"{section}.pingRole", SettingKind.Role, saved => ServerSettings.Channel(cs ? saved.Esports.CounterStrikePingRoleId : saved.Esports.Dota2PingRoleId), (saved, value) =>
            saved.With(cs ? saved.Esports with { CounterStrikePingRoleId = ServerSettings.Id(value) } : saved.Esports with { Dota2PingRoleId = ServerSettings.Id(value) }))
            { Parent = "esports.reminders" };
        yield return new($"{section}.teams", SettingKind.Teams, saved => Text((cs ? saved.Esports.CounterStrikeTeamIds : saved.Esports.Dota2TeamIds)?.Select(Text)), (saved, value) =>
        {
            long[]? teams = List(value)?.Select(item => long.Parse(item, CultureInfo.InvariantCulture)).ToArray();
            return saved.With(cs ? saved.Esports with { CounterStrikeTeamIds = teams } : saved.Esports with { Dota2TeamIds = teams });
        })
        {
            Inherited = saved => string.Join(',', Setup(saved).Teams.Select(Text)),
            Limit = setup => setup.MaxTeams
        };
        yield return new($"{section}.twitch", SettingKind.TwitchChannels, saved => Text(cs ? saved.Esports.CounterStrikeTwitchChannels : saved.Esports.Dota2TwitchChannels), (saved, value) =>
            saved.With(cs ? saved.Esports with { CounterStrikeTwitchChannels = List(value) } : saved.Esports with { Dota2TwitchChannels = List(value) }))
        {
            Inherited = saved => string.Join(',', Setup(saved).TwitchChannels.Select(TwitchHandles.Parse).OfType<string>()),
            Limit = setup => setup.MaxTwitchChannels
        };
        yield return Streams("streams", SettingKind.Toggle, own => ServerSettings.Text(own.Enabled), (own, value) => own with { Enabled = value == "true" }, null);
        yield return Streams("streamOrder", SettingKind.Order, own => own.Priority, (own, value) => own with { Priority = value }, "streams") with { Choices = StreamDiscoveryPreferences.Criteria };
        yield return Streams("ownStreamLists", SettingKind.Toggle, own => ServerSettings.Text(!own.CommunityLists), (own, value) => own with { CommunityLists = value != "true" }, "streams");
        yield return Streams("streamLanguages", SettingKind.Words, own => own.Languages, (own, value) => own with { Languages = StreamDiscoveryPreferences.NormalizeList(value, true) }, "ownStreamLists")
            with { Unit = "language" };
        yield return Streams("streamCountries", SettingKind.Words, own => own.Countries, (own, value) => own with { Countries = value }, "ownStreamLists");
        yield return Streams("streamTags", SettingKind.Words, own => own.Tags, (own, value) => own with { Tags = value }, "ownStreamLists");
        yield return new($"{section}.names", SettingKind.TeamNames, saved => (cs ? saved.Esports.CounterStrikeTeamAliases : saved.Esports.Dota2TeamAliases) is { } names ? Lines(names) : Default,
            (saved, value) =>
            {
                var names = value == Default ? null : Names(value);
                return saved.With(cs ? saved.Esports with { CounterStrikeTeamAliases = names } : saved.Esports with { Dota2TeamAliases = names });
            })
            { Inherited = saved => Lines(Setup(saved).TeamNames) };
    }

    /// <summary>The list as it is saved, or null when an item isn't allowed.</summary>
    public static string? Check(ServerSettings.Definition setting, string value, EsportsSetup setup)
    {
        if (setting.Kind == SettingKind.TeamNames)
            return value == Default ? value : Names(value) is { } names ? Lines(names) : null;
        if (setting.Kind == SettingKind.Order)
        {
            string[] order = StreamDiscoveryPreferences.Split(value);
            return order.Distinct().Count() == order.Length && order.All(setting.Choices!.Contains) ? string.Join(',', order) : null;
        }
        if (setting.Kind == SettingKind.Words)
        {
            string words = StreamDiscoveryPreferences.NormalizeList(value, setting.Unit == "language");
            return (setting.Unit == "language" ? new StreamDiscoveryPreferences(Languages: words) : new(Tags: words)).IsValid ? words : null;
        }
        if (List(value) is not { } items)
            return value;
        var allowed = items.Select(item => setting.Kind == SettingKind.TwitchChannels ? TwitchHandles.Parse(item)
            : long.TryParse(item, NumberStyles.None, CultureInfo.InvariantCulture, out long id) && id > 0 ? Text(id) : null).Distinct().ToArray();
        return allowed.Contains(null) || allowed.Length > setting.Limit!(setup) ? null : string.Join(',', allowed);
    }

    private static string Text(long id) => id.ToString(CultureInfo.InvariantCulture);
    private static string Text(IEnumerable<string>? items) => items is null ? Default : string.Join(',', items);
    private static string[]? List(string value) => value == Default ? null : value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    private static string Lines(IEnumerable<KeyValuePair<string, long>> names) => string.Join('\n', names.Select(item => $"{item.Key}={Text(item.Value)}"));

    private static Dictionary<string, long>? Names(string value)
    {
        var names = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
        foreach (string line in value.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
        {
            int separator = line.LastIndexOf('=');
            string name = separator < 0 ? "" : line[..separator].Trim();
            // "inherit" and "none" are words of the old form and the command.
            if (name.Length is 0 or > 40 || name.Contains(',') || name.Any(char.IsControl) || name.ToLowerInvariant() is "inherit" or "none" or Default
                || !long.TryParse(line[(separator + 1)..].Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out long id) || id <= 0 || !names.TryAdd(name, id)
                || names.Count > MaxNames)
                return null;
        }
        return names;
    }
}
