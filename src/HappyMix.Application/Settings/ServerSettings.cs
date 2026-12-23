using System.Globalization;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Looks;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Application.Activity;
using HappyMix.Application.Coins;
using HappyMix.Application.Guilds;
using HappyMix.Application.Soundpad;
using HappyMix.Domain.Abstractions;
using HappyMix.Domain.Esports;
using MediatR;
using Microsoft.Extensions.Logging;

namespace HappyMix.Application.Settings;

public enum SettingKind { Toggle, Number, Choice, Channel, Role, Roles, TimeZone, Teams, TwitchChannels, Words, Order, TeamNames }

/// <summary>
/// One server setting as the Settings page shows it. Values are text: true or false, a number, a choice, a channel id (empty
/// for the default channel) or role ids with commas. The lists of a game are described in <see cref="EsportsGameSettings"/>.
/// </summary>
/// <param name="Max">The highest number, or how many items a list may have.</param>
/// <param name="Parent">The switch that has to be on for this one to matter.</param>
/// <param name="Inherited">What the value "default" (or, for a choice, an empty one) stands for right now.</param>
public sealed record ServerSetting(string Key, string Section, SettingKind Kind, string Value, string Default, int? Min, int? Max, string? Unit,
    IReadOnlyList<string>? Choices, string? Parent, string? Inherited = null);

public sealed record GetServerSettingsQuery(ulong GuildId, string DefaultTimeZone) : IQuery<IReadOnlyList<ServerSetting>>;

/// <summary>Saves all of <paramref name="Changes"/> (key to value) or, when one isn't valid, none of them.</summary>
/// <param name="Channels">Channels HappyMix can post in.</param>
/// <param name="Roles">The server's roles, without @everyone.</param>
public sealed record SaveServerSettingsCommand(ulong GuildId, ulong UserId, string DefaultTimeZone, IReadOnlyDictionary<string, string> Changes,
    IReadOnlyCollection<ulong> Channels, IReadOnlyCollection<ulong> Roles) : ICommand<IReadOnlyList<ServerSetting>>;

/// <summary>Every server setting, described once: the page is drawn and changes are checked from this list.</summary>
internal static class ServerSettings
{
    /// <summary>What is saved now, from all the places settings live in.</summary>
    internal sealed record Saved(GuildSettings Server, CoinSettings Coins, SoundpadSettings Soundpad, MembershipSettings Members, ServerRules Rules, LookSettings Looks, EsportsSetup Setup)
    {
        public GuildEsportsPreferences Esports => Server.Preferences ?? GuildEsportsPreferences.Default;
        public Saved With(GuildEsportsPreferences esports) => this with { Server = Server with { Preferences = esports } };
        public static Saved Defaults(ulong guildId, string timeZone, EsportsSetup setup) =>
            new(new(guildId, 0, timeZone), new(guildId), new(guildId), new(guildId), new(guildId), new(guildId), setup);
    }

    internal sealed record Definition(string Key, SettingKind Kind, Func<Saved, string> Read, Func<Saved, string, Saved> Write)
    {
        public int? Min { get; init; }
        public int? Max { get; init; }
        public string? Unit { get; init; }
        public string[]? Choices { get; init; }
        public string? Parent { get; init; }
        public Func<Saved, string>? Inherited { get; init; }
        public Func<EsportsSetup, int>? Limit { get; init; }
        public string Section => Key[..Key.IndexOf('.', StringComparison.Ordinal)];

        /// <summary>The value as it is saved, or null when it isn't allowed.</summary>
        public string? Check(string value, SaveServerSettingsCommand command, EsportsSetup setup)
        {
            value = value.Trim();
            switch (Kind)
            {
                case SettingKind.Toggle: return value is "true" or "false" ? value : null;
                case SettingKind.Number:
                    return int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out int number) && number >= Min && number <= Max ? Text(number) : null;
                case SettingKind.Choice: return Choices!.Contains(value) ? value : null;
                case SettingKind.Channel: return value.Length == 0 || (Ids(value) is [var channel] && command.Channels.Contains(channel)) ? value : null;
                case SettingKind.Role: return value.Length == 0 || (Ids(value) is [var role] && command.Roles.Contains(role)) ? value : null;
                case SettingKind.Roles:
                    return Ids(value) is { } roles && roles.All(command.Roles.Contains) ? string.Join(',', roles.Distinct().Select(Text)) : null;
                case SettingKind.TimeZone: return TimeZoneInfo.TryFindSystemTimeZoneById(value, out var zone) && (zone.HasIanaId || zone.Id == "UTC") ? zone.Id : null;
                default: return EsportsGameSettings.Check(this, value, setup);
            }
        }
    }

    internal static string Text(bool value) => value ? "true" : "false";
    private static string Text(int value) => value.ToString(CultureInfo.InvariantCulture);
    private static string Text(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    internal static string Channel(ulong? value) => value is null or 0 ? "" : Text(value.Value);
    private static int Number(string value) => int.Parse(value, CultureInfo.InvariantCulture);
    internal static ulong? Id(string value) => value.Length == 0 ? null : ulong.Parse(value, CultureInfo.InvariantCulture);
    private static ulong[]? Ids(string value)
    {
        string[] parts = value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        ulong[] ids = parts.Select(part => ulong.TryParse(part, NumberStyles.None, CultureInfo.InvariantCulture, out ulong id) ? id : 0).ToArray();
        return ids.Contains(0UL) ? null : ids;
    }

    private static Definition Toggle(string key, Func<Saved, bool> read, Func<Saved, bool, Saved> write, string? parent = null) =>
        new(key, SettingKind.Toggle, saved => Text(read(saved)), (saved, value) => write(saved, value == "true")) { Parent = parent };
    private static Definition Amount(string key, int min, int max, string? unit, Func<Saved, int> read, Func<Saved, int, Saved> write, string? parent = null) =>
        new(key, SettingKind.Number, saved => Text(read(saved)), (saved, value) => write(saved, Number(value))) { Min = min, Max = max, Unit = unit, Parent = parent };
    private static Definition Posts(string key, EsportsNotifications kind) => Toggle(key, saved => saved.Esports.Notifications.HasFlag(kind),
        (saved, on) => saved.With(saved.Esports with { Notifications = on ? saved.Esports.Notifications | kind : saved.Esports.Notifications & ~kind }));

    public static readonly IReadOnlyList<Definition> All =
    [
        new("general.channel", SettingKind.Channel, saved => Channel(saved.Server.ChannelId), (saved, value) => saved with { Server = saved.Server with { ChannelId = Id(value) ?? 0 } }),
        new("general.timeZone", SettingKind.TimeZone, saved => saved.Server.TimeZoneId, (saved, value) => saved with { Server = saved.Server with { TimeZoneId = value } }),
        new("general.organizers", SettingKind.Roles, saved => string.Join(',', (saved.Esports.OrganizerRoleIds ?? []).Select(Text)),
            (saved, value) => saved.With(saved.Esports with { OrganizerRoleIds = Ids(value) })),

        Toggle("members.regularsOnly", saved => saved.Members.LeaderboardRegularsOnly, (saved, on) => saved with { Members = saved.Members with { LeaderboardRegularsOnly = on } }),
        Toggle("members.regularsFirst", saved => saved.Members.RegularsFirst, (saved, on) => saved with { Members = saved.Members with { RegularsFirst = on } }),
        Amount("members.birthdayHour", 0, 23, "hour", saved => saved.Rules.BirthdayHour, (saved, value) => saved with { Rules = saved.Rules with { BirthdayHour = value } }),
        Amount("members.linkedAccounts", 1, 20, "accounts", saved => saved.Rules.LinkedAccounts, (saved, value) => saved with { Rules = saved.Rules with { LinkedAccounts = value } }),
        Toggle("members.movingPictures", saved => saved.Looks.MovingPictures, (saved, on) => saved with { Looks = saved.Looks with { MovingPictures = on } }),
        Amount("members.pictureSize", 1, LookSettings.MaxPictureMegabytes, "megabytes", saved => saved.Looks.PictureMegabytes, (saved, value) => saved with { Looks = saved.Looks with { PictureMegabytes = value } }, "members.movingPictures"),

        Amount("leaderboard.weekMatches", 1, 100, "matches", saved => saved.Rules.WeekMatches, (saved, value) => saved with { Rules = saved.Rules with { WeekMatches = value } }),
        Amount("leaderboard.allTimeMatches", 1, 1000, "matches", saved => saved.Rules.AllTimeMatches, (saved, value) => saved with { Rules = saved.Rules with { AllTimeMatches = value } }),
        Amount("leaderboard.topGames", 3, 50, "games", saved => saved.Rules.TopGames, (saved, value) => saved with { Rules = saved.Rules with { TopGames = value } }),
        Amount("leaderboard.titleHour", 0, 23, "hour", saved => saved.Rules.TitleHour, (saved, value) => saved with { Rules = saved.Rules with { TitleHour = value } }),

        Amount("events.inviteDays", 1, 30, "days", saved => saved.Rules.InviteDays, (saved, value) => saved with { Rules = saved.Rules with { InviteDays = value } }),
        Amount("events.people", 1, ServerRules.MostInvitees, "people", saved => saved.Rules.MaxInvitees, (saved, value) => saved with { Rules = saved.Rules with { MaxInvitees = value } }),

        Amount("clips.repostMinutes", 0, 1440, "minutes", saved => saved.Rules.ClipRepostMinutes, (saved, value) => saved with { Rules = saved.Rules with { ClipRepostMinutes = value } }),
        Amount("clips.misses", 1, 30, "checks", saved => saved.Rules.ClipMisses, (saved, value) => saved with { Rules = saved.Rules with { ClipMisses = value } }),

        Toggle("coins.enabled", saved => saved.Coins.Enabled, (saved, on) => saved with { Coins = saved.Coins with { Enabled = on } }),
        Amount("coins.voice", 0, CoinRules.MaxRate, "coins", saved => saved.Coins.VoicePerHour, (saved, value) => saved with { Coins = saved.Coins with { VoicePerHour = value } }, "coins.enabled"),
        Amount("coins.message", 0, CoinRules.MaxRate, "coins", saved => saved.Coins.PerMessage, (saved, value) => saved with { Coins = saved.Coins with { PerMessage = value } }, "coins.enabled"),
        Amount("coins.messagesPerDay", 0, CoinRules.MaxMessagesPerDay, "messages", saved => saved.Coins.MessagesPerDay, (saved, value) => saved with { Coins = saved.Coins with { MessagesPerDay = value } }, "coins.enabled"),
        Amount("coins.weeklyTitle", 0, CoinRules.MaxPrice, "coins", saved => saved.Coins.WeeklyTitle, (saved, value) => saved with { Coins = saved.Coins with { WeeklyTitle = value } }, "coins.enabled"),
        new("coins.penaltyChannel", SettingKind.Channel, saved => Channel(saved.Coins.PenaltyChannelId), (saved, value) => saved with { Coins = saved.Coins with { PenaltyChannelId = Id(value) ?? 0 } }) { Parent = "coins.enabled" },
        Amount("coins.appealDays", 1, AppealRules.MaxDays, "days", saved => saved.Coins.AppealDays, (saved, value) => saved with { Coins = saved.Coins with { AppealDays = value } }, "coins.enabled"),
        Amount("coins.appealHours", 1, AppealRules.MaxVoteHours, "hours", saved => saved.Coins.AppealVoteHours, (saved, value) => saved with { Coins = saved.Coins with { AppealVoteHours = value } }, "coins.enabled"),
        new("coins.odds", SettingKind.Choice, saved => saved.Coins.Odds, (saved, value) => saved with { Coins = saved.Coins with { Odds = value } })
            { Choices = [OddsFrom.Players, OddsFrom.Bookmakers], Parent = "coins.enabled" },
        Amount("coins.maxBet", 1, CoinRules.MaxBet, "coins", saved => saved.Coins.MaxBookmakerBet, (saved, value) => saved with { Coins = saved.Coins with { MaxBookmakerBet = value } }, "coins.enabled"),

        Toggle("coins.looks", saved => saved.Looks.Enabled, (saved, on) => saved with { Looks = saved.Looks with { Enabled = on } }, "coins.enabled"),
        Toggle("coins.looksFree", saved => saved.Looks.AdminsFree, (saved, on) => saved with { Looks = saved.Looks with { AdminsFree = on } }, "coins.looks"),
        Amount("coins.lookBadge", 0, CoinRules.MaxPrice, "coins", saved => saved.Looks.BadgePrice, (saved, value) => saved with { Looks = saved.Looks with { BadgePrice = value } }, "coins.looks"),
        Amount("coins.lookName", 0, CoinRules.MaxPrice, "coins", saved => saved.Looks.NamePrice, (saved, value) => saved with { Looks = saved.Looks with { NamePrice = value } }, "coins.looks"),
        Amount("coins.lookFont", 0, CoinRules.MaxPrice, "coins", saved => saved.Looks.FontPrice, (saved, value) => saved with { Looks = saved.Looks with { FontPrice = value } }, "coins.looks"),
        Amount("coins.lookPlate", 0, CoinRules.MaxPrice, "coins", saved => saved.Looks.PlatePrice, (saved, value) => saved with { Looks = saved.Looks with { PlatePrice = value } }, "coins.looks"),
        Amount("coins.lookFrame", 0, CoinRules.MaxPrice, "coins", saved => saved.Looks.FramePrice, (saved, value) => saved with { Looks = saved.Looks with { FramePrice = value } }, "coins.looks"),
        Amount("coins.lookMoving", 0, CoinRules.MaxPrice, "coins", saved => saved.Looks.MovingFramePrice, (saved, value) => saved with { Looks = saved.Looks with { MovingFramePrice = value } }, "coins.looks"),
        Amount("coins.lookEffect", 0, CoinRules.MaxPrice, "coins", saved => saved.Looks.EffectPrice, (saved, value) => saved with { Looks = saved.Looks with { EffectPrice = value } }, "coins.looks"),

        Toggle("soundpad.enabled", saved => saved.Soundpad.Enabled, (saved, on) => saved with { Soundpad = saved.Soundpad with { Enabled = on } }),
        new("soundpad.callers", SettingKind.Choice, saved => saved.Soundpad.WhoCanCall, (saved, value) => saved with { Soundpad = saved.Soundpad with { WhoCanCall = value } })
            { Choices = [SoundpadCallers.Everyone, SoundpadCallers.Admins], Parent = "soundpad.enabled" },
        Amount("soundpad.callPrice", 0, SoundpadRules.MaxPrice, "coins", saved => saved.Soundpad.CallPrice, (saved, value) => saved with { Soundpad = saved.Soundpad with { CallPrice = value } }, "soundpad.enabled"),
        Toggle("soundpad.adminsFree", saved => saved.Soundpad.AdminsPlayFree, (saved, on) => saved with { Soundpad = saved.Soundpad with { AdminsPlayFree = on } }, "soundpad.enabled"),
        Toggle("soundpad.mustBeInChannel", saved => saved.Soundpad.MustBeInChannel, (saved, on) => saved with { Soundpad = saved.Soundpad with { MustBeInChannel = on } }, "soundpad.enabled"),
        Toggle("soundpad.moveBusy", saved => saved.Soundpad.MoveBusyBot, (saved, on) => saved with { Soundpad = saved.Soundpad with { MoveBusyBot = on } }, "soundpad.enabled"),
        Toggle("soundpad.stay", saved => saved.Soundpad.StayInChannel, (saved, on) => saved with { Soundpad = saved.Soundpad with { StayInChannel = on } }, "soundpad.enabled"),
        Amount("soundpad.idle", 1, SoundpadRules.MaxIdleMinutes, "minutes", saved => saved.Soundpad.IdleMinutes, (saved, value) => saved with { Soundpad = saved.Soundpad with { IdleMinutes = value } }, "soundpad.enabled"),
        Toggle("soundpad.leaveAlone", saved => saved.Soundpad.LeaveWhenAlone, (saved, on) => saved with { Soundpad = saved.Soundpad with { LeaveWhenAlone = on } }, "soundpad.enabled"),
        Amount("soundpad.cooldown", 0, SoundpadRules.MaxCooldownSeconds, "seconds", saved => saved.Soundpad.CooldownSeconds, (saved, value) => saved with { Soundpad = saved.Soundpad with { CooldownSeconds = value } }, "soundpad.enabled"),
        Amount("soundpad.perMinute", 0, SoundpadRules.MaxPerMinuteLimit, "sounds", saved => saved.Soundpad.MaxPerMinute, (saved, value) => saved with { Soundpad = saved.Soundpad with { MaxPerMinute = value } }, "soundpad.enabled"),
        Amount("soundpad.length", 1, SoundpadRules.MaxClipSeconds, "seconds", saved => saved.Soundpad.MaxSeconds, (saved, value) => saved with { Soundpad = saved.Soundpad with { MaxSeconds = value } }, "soundpad.enabled"),
        Amount("soundpad.queue", 1, SoundpadRules.MaxQueue, "sounds", saved => saved.Soundpad.QueueSize, (saved, value) => saved with { Soundpad = saved.Soundpad with { QueueSize = value } }, "soundpad.enabled"),
        Amount("soundpad.volume", SoundpadRules.MinVolume, SoundpadRules.MaxVolume, "percent", saved => saved.Soundpad.Volume, (saved, value) => saved with { Soundpad = saved.Soundpad with { Volume = value } }, "soundpad.enabled"),

        Posts("esports.schedule", EsportsNotifications.Schedule),
        Posts("esports.reminders", EsportsNotifications.Reminders),
        Amount("esports.lead", 1, 1440, "minutes", saved => saved.Esports.ReminderMinutes, (saved, value) => saved.With(saved.Esports with { ReminderMinutes = value }), "esports.reminders"),
        Toggle("esports.starts", saved => saved.Esports.MatchStarts, (saved, on) => saved.With(saved.Esports with { MatchStarts = on })),
        Posts("esports.maps", EsportsNotifications.Maps),
        Posts("esports.results", EsportsNotifications.Results),
        Toggle("esports.weekly", saved => saved.Esports.WeeklyPost, (saved, on) => saved.With(saved.Esports with { WeeklyPost = on })),
        new("esports.weekStart", SettingKind.Choice, saved => saved.Esports.WeekStart.ToString(), (saved, value) => saved.With(saved.Esports with { WeekStart = Enum.Parse<DayOfWeek>(value) }))
            { Choices = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] },
        Amount("esports.weeklyHour", 0, 23, "hour", saved => saved.Esports.WeeklyHour, (saved, value) => saved.With(saved.Esports with { WeeklyHour = value }), "esports.weekly"),
        new("esports.weeklyChannel", SettingKind.Channel, saved => Channel(saved.Esports.WeeklyChannelId), (saved, value) => saved.With(saved.Esports with { WeeklyChannelId = Id(value) })) { Parent = "esports.weekly" },
        Toggle("esports.weeklyCs", saved => saved.Esports.WeeklyCounterStrike, (saved, on) => saved.With(saved.Esports with { WeeklyCounterStrike = on }), "esports.weekly"),
        Toggle("esports.weeklyDota", saved => saved.Esports.WeeklyDota2, (saved, on) => saved.With(saved.Esports with { WeeklyDota2 = on }), "esports.weekly"),

        .. EsportsGameSettings.For("cs2", Esport.CounterStrike2),
        .. EsportsGameSettings.For("dota2", Esport.Dota2)
    ];
}

internal sealed partial class ServerSettingsHandlers(ISender sender, IGuildSettingsStore server, ICoinStore coins, ISoundpadStore soundpad, IMembershipStore members,
    IServerRulesStore rules, ILookStore looks, EsportsSetup setup, ILogger<ServerSettingsHandlers> logger) :
    IQueryHandler<GetServerSettingsQuery, IReadOnlyList<ServerSetting>>, ICommandHandler<SaveServerSettingsCommand, IReadOnlyList<ServerSetting>>
{
    public async Task<Result<IReadOnlyList<ServerSetting>>> Handle(GetServerSettingsQuery query, CancellationToken cancellationToken) =>
        Result.Success<IReadOnlyList<ServerSetting>>(Describe(await LoadAsync(query.GuildId, query.DefaultTimeZone, cancellationToken), query.DefaultTimeZone));

    public async Task<Result<IReadOnlyList<ServerSetting>>> Handle(SaveServerSettingsCommand command, CancellationToken cancellationToken)
    {
        var before = await LoadAsync(command.GuildId, command.DefaultTimeZone, cancellationToken);
        var valid = new List<(ServerSettings.Definition Setting, string Old, string Value)>();
        foreach (var (key, value) in command.Changes)
        {
            var setting = ServerSettings.All.FirstOrDefault(item => item.Key == key);
            if (setting?.Check(value, command, setup) is not { } allowed)
                return Result.Failure<IReadOnlyList<ServerSetting>>(new ErrorDescriptor("setting:" + key, "App_Cfg_Invalid"));
            // An untouched value isn't written, so a channel deleted in Discord doesn't stop other changes.
            string old = setting.Read(before);
            if (old != allowed)
                valid.Add((setting, old, allowed));
        }
        // In the page's order: a list of its own is switched on before its items change.
        valid.Sort((one, other) => Position(one.Setting).CompareTo(Position(other.Setting)));
        ServerSettings.Saved Apply(ServerSettings.Saved saved) => valid.Aggregate(saved, (current, change) => change.Setting.Write(current, change.Value));
        var after = Apply(before);
        if (after.Server != before.Server)
            // Applied to the newest copy: the weekly post marks its week in the same record.
            await sender.Send(new UpdateGuildSettingsCommand(command.GuildId, command.DefaultTimeZone, saved => Apply(before with { Server = saved }).Server), cancellationToken);
        if (after.Coins != before.Coins)
            await sender.Send(new SaveCoinSettingsCommand(after.Coins), cancellationToken);
        if (after.Soundpad != before.Soundpad)
            await sender.Send(new SaveSoundpadSettingsCommand(after.Soundpad), cancellationToken);
        if (after.Members != before.Members)
            await sender.Send(new SaveMembershipSettingsCommand(command.GuildId, after.Members.LeaderboardRegularsOnly, after.Members.RegularsFirst), cancellationToken);
        if (after.Rules != before.Rules)
            await rules.SaveAsync(after.Rules, cancellationToken);
        if (after.Looks != before.Looks)
            await looks.SaveSettingsAsync(after.Looks, cancellationToken);
        foreach (var (setting, old, value) in valid)
            LogChanged(logger, setting.Key, old, value, command.UserId, command.GuildId);
        return Result.Success<IReadOnlyList<ServerSetting>>(Describe(await LoadAsync(command.GuildId, command.DefaultTimeZone, cancellationToken), command.DefaultTimeZone));
    }

    private async Task<ServerSettings.Saved> LoadAsync(ulong guildId, string timeZone, CancellationToken cancellationToken) =>
        new(await server.GetAsync(guildId, cancellationToken) ?? new GuildSettings(guildId, 0, timeZone), await coins.GetSettingsAsync(guildId, cancellationToken),
            await soundpad.GetSettingsAsync(guildId, cancellationToken), await members.GetSettingsAsync(guildId, cancellationToken), await rules.GetAsync(guildId, cancellationToken),
            await looks.GetSettingsAsync(guildId, cancellationToken), setup);

    private static int Position(ServerSettings.Definition setting) => ServerSettings.All.TakeWhile(item => item != setting).Count();

    private ServerSetting[] Describe(ServerSettings.Saved saved, string timeZone)
    {
        var defaults = ServerSettings.Saved.Defaults(saved.Server.GuildId, timeZone, setup);
        return ServerSettings.All.Select(item => new ServerSetting(item.Key, item.Section, item.Kind, item.Read(saved), item.Read(defaults), item.Min, item.Limit?.Invoke(setup) ?? item.Max, item.Unit,
            item.Choices, item.Parent, item.Inherited?.Invoke(saved))).ToArray();
    }

    [LoggerMessage(EventId = 1, EventName = "SettingChanged", Level = LogLevel.Information,
        Message = "Setting {Setting} changed from '{Before}' to '{After}' by user {UserId} in server {GuildId}")]
    private static partial void LogChanged(ILogger logger, string setting, string before, string after, ulong userId, ulong guildId);
}
