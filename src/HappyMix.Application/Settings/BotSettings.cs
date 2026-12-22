using System.Globalization;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Settings;
using HappyMix.Domain.Abstractions;
using Microsoft.Extensions.Logging;

namespace HappyMix.Application.Settings;

/// <summary>Settings of the whole bot, for its owner, in the shape of <see cref="ServerSetting"/>.</summary>
/// <param name="Servers">Servers the owner may choose.</param>
public sealed record GetBotSettingsQuery(IReadOnlyCollection<ulong> Servers) : IQuery<IReadOnlyList<ServerSetting>>;

/// <summary>Saves all of <paramref name="Changes"/> or, when one isn't valid, none of them.</summary>
/// <param name="Channels">Channels HappyMix can post in on the server that gets the release posts.</param>
public sealed record SaveBotSettingsCommand(ulong UserId, IReadOnlyDictionary<string, string> Changes, IReadOnlyCollection<ulong> Servers,
    IReadOnlyCollection<ulong> Channels) : ICommand<IReadOnlyList<ServerSetting>>;

/// <summary>How often a job runs; null for the usual interval.</summary>
public sealed record SetJobIntervalCommand(ulong UserId, string Name, int? Minutes) : ICommand;

internal static class BotSettings
{
    public const string ReleaseServer = "releases.server", ReleaseChannel = "releases.channel";

    /// <param name="Fallback">What the bot uses when no configuration file has a value.</param>
    internal sealed record Definition(string Key, string Path, SettingKind Kind, string Fallback, int? Min = null, int? Max = null, string? Unit = null, string[]? Choices = null)
    {
        /// <summary>The value as it is saved, or null when it isn't allowed.</summary>
        public string? Check(string value, SaveBotSettingsCommand command)
        {
            value = value.Trim();
            switch (Kind)
            {
                case SettingKind.Number:
                    return int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out int number) && number >= Min && number <= Max
                        ? number.ToString(CultureInfo.InvariantCulture) : null;
                case SettingKind.Channel: return value.Length == 0 || Allowed(value, command.Channels) ? value : null;
                case SettingKind.Words:
                    string words = StreamDiscoveryPreferences.NormalizeList(value, Unit == "language");
                    return (Unit == "language" ? new StreamDiscoveryPreferences(Languages: words) : new(Tags: words)).IsValid ? words : null;
                default: return Key == ReleaseServer ? Allowed(value, command.Servers) ? value : null : Choices!.Contains(value) ? value : null;
            }
        }

        private static bool Allowed(string value, IReadOnlyCollection<ulong> ids) =>
            ulong.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out ulong id) && ids.Contains(id);

        /// <summary>The files write 0 for "no channel".</summary>
        public string Shown(string? saved) => saved is null ? Fallback : Kind == SettingKind.Channel && saved == "0" ? "" : saved;
    }

    private static readonly string[] Languages = ["en", "uk", "ru"];

    public static readonly IReadOnlyList<Definition> All =
    [
        new("community.language", "CommunityDefaults:Language", SettingKind.Choice, "uk", Choices: Languages),
        new("community.streamLanguages", "CommunityDefaults:StreamLanguages", SettingKind.Words, CommunityDefaults.Ukrainian.StreamLanguages, Unit: "language"),
        new("community.streamCountries", "CommunityDefaults:StreamCountries", SettingKind.Words, CommunityDefaults.Ukrainian.StreamCountries),
        new("community.streamTags", "CommunityDefaults:StreamTags", SettingKind.Words, CommunityDefaults.Ukrainian.StreamTags),
        new("community.reminder", "EventNotifications:ReminderMinutes", SettingKind.Number, "15", 1, 1440, "minutes"),
        new("logs.days", "Logs:RetentionDays", SettingKind.Number, "14", 1, 365, "days"),
        new("logs.entries", "Logs:MaxEntries", SettingKind.Number, "50000", 1_000, 1_000_000, "entries"),
        new(ReleaseServer, "ReleaseAnnouncements:GuildId", SettingKind.Choice, "0"),
        new(ReleaseChannel, "ReleaseAnnouncements:ChannelId", SettingKind.Channel, ""),
        new("releases.language", "ReleaseAnnouncements:Language", SettingKind.Choice, "en", Choices: Languages)
    ];
}

internal sealed partial class BotSettingsHandlers(IBotConfiguration configuration, ILogger<BotSettingsHandlers> logger) :
    IQueryHandler<GetBotSettingsQuery, IReadOnlyList<ServerSetting>>, ICommandHandler<SaveBotSettingsCommand, IReadOnlyList<ServerSetting>>, ICommandHandler<SetJobIntervalCommand>
{
    public Task<Result<IReadOnlyList<ServerSetting>>> Handle(GetBotSettingsQuery query, CancellationToken cancellationToken) =>
        Task.FromResult(Result.Success<IReadOnlyList<ServerSetting>>(Describe(query.Servers)));

    public async Task<Result<IReadOnlyList<ServerSetting>>> Handle(SaveBotSettingsCommand command, CancellationToken cancellationToken)
    {
        var changes = new Dictionary<string, string?>();
        foreach (var (key, value) in command.Changes)
        {
            var setting = BotSettings.All.FirstOrDefault(item => item.Key == key);
            if (setting?.Check(value, command) is not { } allowed)
                return Result.Failure<IReadOnlyList<ServerSetting>>(new ErrorDescriptor("setting:" + key, "App_Cfg_Invalid"));
            string before = setting.Shown(configuration.Read(setting.Path));
            if (before == allowed)
                continue;
            changes[setting.Path] = allowed == setting.Shown(configuration.ReadUsual(setting.Path)) ? null : allowed;
            LogChanged(logger, key, before, allowed, command.UserId);
        }
        // A channel belongs to its server: another server starts without one.
        if (command.Changes.ContainsKey(BotSettings.ReleaseServer) && !command.Changes.ContainsKey(BotSettings.ReleaseChannel)
            && changes.TryGetValue("ReleaseAnnouncements:GuildId", out string? server))
            changes["ReleaseAnnouncements:ChannelId"] = server is null ? null : "0";
        if (changes.Count > 0)
            await configuration.SaveAsync(changes, cancellationToken);
        return Result.Success<IReadOnlyList<ServerSetting>>(Describe(command.Servers));
    }

    public async Task<Result> Handle(SetJobIntervalCommand command, CancellationToken cancellationToken)
    {
        if (BotJobs.Find(command.Name) is not { } job || command.Minutes is { } minutes && (minutes < job.Min || minutes > job.Max))
            return Result.Failure(new ErrorDescriptor("Jobs.Interval", "App_Cfg_Invalid"));
        string before = configuration.Read(job.Path) ?? "usual";
        string? after = command.Minutes is null || command.Minutes == job.Every ? null : command.Minutes.Value.ToString(CultureInfo.InvariantCulture);
        await configuration.SaveAsync(new Dictionary<string, string?> { [job.Path] = after }, cancellationToken);
        after ??= "usual";
        LogChanged(logger, job.Path, before, after, command.UserId);
        return Result.Success();
    }

    private ServerSetting[] Describe(IReadOnlyCollection<ulong> servers) => BotSettings.All.Select(item =>
    {
        string value = item.Shown(configuration.Read(item.Path)), usual = item.Shown(configuration.ReadUsual(item.Path));
        var choices = item.Key == BotSettings.ReleaseServer
            ? servers.Select(id => id.ToString(CultureInfo.InvariantCulture)).Union([value]).ToArray() : item.Choices;
        return new ServerSetting(item.Key, item.Key[..item.Key.IndexOf('.', StringComparison.Ordinal)], item.Kind, value, usual, item.Min, item.Max, item.Unit, choices, null);
    }).ToArray();

    [LoggerMessage(EventId = 2, EventName = "BotSettingChanged", Level = LogLevel.Information, Message = "Bot setting {Setting} changed from '{Before}' to '{After}' by user {UserId}")]
    private static partial void LogChanged(ILogger logger, string setting, string before, string after, ulong userId);
}
