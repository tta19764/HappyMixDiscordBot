using Discord;
using Discord.Interactions;

namespace HappyMix.Bot.Interactions;

/// <param name="Administrator">Only administrators can use it, so nobody else is shown it.</param>
public sealed record CommandGuide(string Path, string Description, string Flow, SlashCommandParameterInfo[] Options, bool Administrator)
{
    /// <summary>"vote" for "vote create"; commands without a group are together under "general".</summary>
    public string Group => Path.Split(' ') is [var group, _, ..] ? group : CommandHelp.General;
}

/// <summary>The texts of /help and of the dashboard's Help page. The dashboard finds their translations by the English text.</summary>
internal static class CommandHelp
{
    internal const string General = "general";
    /// <summary>The most characters Discord takes in one message.</summary>
    internal const int MessageLength = 2000;

    internal static string Flow(string group) => group switch
    {
        "group" => "Create a group, invite a specific Discord account, and have that account accept. Members can then check rosters, games, and shared availability. The organizer or a moderator manages the group.",
        "barotrauma" => "Use /barotrauma crew to see who plays what and pick your job from the menu, and /barotrauma mods for the server's mod list with links. More is on the dashboard under Games.",
        "game-news" => "Create a subscription by Steam App ID or store link. Anyone can subscribe to an existing game. Its kinds of news are chosen, and the subscription deleted, on the dashboard.",
        "notify" => "Organizers and administrators use /notify set to pick a group or event from the list and change only the options they supply. Events use their group's channel notifications until they get their own.",
        "vote" => "Use /vote create in the channel where people should vote, or /vote buy and /vote play to ask who will buy or play a game; pick a group to limit it to its members. Votes started on the dashboard appear in Discord too when a channel is chosen. Vote with the menu or buttons under the message.",
        "event" => "Plan an event for a group or for people you mention, then answer, confirm or cancel it here. Pick the event and its date from the suggestions. Invitations also arrive as direct messages with buttons.",
        "availability" => "Set today's hours or a recurring weekday, then check your saved windows. Earlier end times roll into the next day. Weekly hours show as recurring on the group board.",
        "settings" => "Administrators can check the server's settings, choose the announcement channels and turn esports messages on or off. Teams, streams, roles and everything else are on the dashboard under Settings.",
        "soundpad" => "Join a voice channel, use /soundpad call to bring the bot in, then /soundpad play or the buttons from /soundpad panel. Sounds cost coins; administrators set prices, limits and who may use it on the dashboard.",
        "games" => "Keep a list of your games and how much you want to play each. Link Steam to import your library, and show your Dota 2 and CS2 stats.",
        "watch" => "See where your group stopped in its series and films, and mark what you have watched. Titles are added on the group's Watchlist tab on the dashboard.",
        "utility" => "Find CS2 lineup videos by map, side and grenade, or add one from TikTok or Instagram. In a map channel you can leave the map out. Add the same video again to give it another lineup.",
        _ => "Open the dashboard or look up a command. Administrators can also make invite links for guests."
    };

    internal static CommandGuide[] Read(InteractionService service) => service.Modules.Where(module => !module.IsSubModule)
        .SelectMany(module => ReadModule(module, "", false)).OrderBy(command => command.Path, StringComparer.Ordinal).ToArray();

    private static IEnumerable<CommandGuide> ReadModule(ModuleInfo module, string prefix, bool administrator)
    {
        administrator |= module.DefaultMemberPermissions?.HasFlag(GuildPermission.Administrator) == true;
        if (module.IsSlashGroup)
            prefix += module.SlashGroupName + " ";
        foreach (var command in module.SlashCommands)
        {
            string path = prefix + command.Name;
            yield return new CommandGuide(path, command.Description, Details(path), command.Parameters.ToArray(), administrator);
        }
        foreach (var child in module.SubModules)
            foreach (var command in ReadModule(child, prefix, administrator))
                yield return command;
    }

    /// <summary>What /help answers: every command in one message, one group, or one command; null for an unknown topic.</summary>
    internal static string? Answer(IReadOnlyCollection<CommandGuide> catalog, string? topic)
    {
        string key = string.Join(' ', (topic ?? "").Trim().TrimStart('/').Split(' ', StringSplitOptions.RemoveEmptyEntries));
        if (key.Length == 0)
            return string.Join("\n", catalog.GroupBy(command => command.Group).OrderBy(group => group.Key == General ? 0 : 1)
                .Select(group => group.Key == General ? string.Join(" · ", group.Select(command => $"`/{command.Path}`"))
                    : $"**/{group.Key}** " + string.Join(" · ", group.Select(command => $"`{command.Path[(group.Key.Length + 1)..]}`"))))
                + "\n\nFor details, pick a group or a command as the topic of /help.";
        if (catalog.FirstOrDefault(command => command.Path.Equals(key, StringComparison.OrdinalIgnoreCase)) is { } exact)
            return string.Join("\n", new[] { $"**/{exact.Path}**", exact.Description, exact.Flow }.Where(line => line.Length > 0)
                .Concat(exact.Options.Select(option => $"• `{option.Name}` ({(option.IsRequired ? "required" : "optional")})"
                    + (string.IsNullOrEmpty(option.Description) || option.Description == option.Name ? "" : $" — {option.Description}"))));
        var group = catalog.Where(command => command.Group.Equals(key, StringComparison.OrdinalIgnoreCase)).ToArray();
        return group.Length == 0 ? null
            : $"**{(group[0].Group == General ? "General" : "/" + group[0].Group)}**\n{Flow(group[0].Group)}\n"
                + string.Join("\n", group.Select(command => $"`/{command.Path}` — {command.Description}"));
    }

    private static string Details(string path) => path switch
    {
        "group invite" => "Select the exact account that should receive the DM. Only that account can respond and receive the group role.",
        "group join" => "Use the group name from the invitation sent to your current account. You can also respond using the DM buttons.",
        "group availability" => "Choose a group and optionally a date within the next seven days. Times use the server zone. Recurring entries are labeled separately.",
        "group game-add" => "The organizer or a moderator can supply a game name and an optional Steam app ID or store URL.",
        "group create" => "Choose a unique name. Your server may require an organizer role. Add a description or the first game if needed.",
        "group list" => "Use page to see more. Invitations sent to your current account are included.",
        "group leave" => "Leave the shared membership from any linked account. Organizers must close the group instead.",
        "group remove" => "Select a current member or invitee. Removing a linked member removes the shared membership.",
        "group request-join" => "Only open groups you aren't in are suggested. The organizer gets a message with buttons to answer.",
        "group suggest-game" => "The organizer gets a message and decides whether to add the game.",
        "availability set today" or "availability set timetable" => "Use times like 17 and 00:30, or choose all_day. Repeat to add separate ranges. Set tentative to true for uncertain hours. Choose timezone from the suggestions, e.g. Europe/Kyiv, or omit it to use the server time zone.",
        "availability timetable" => "Review the saved weekday schedule. Use /availability set timetable to add another range. The same day, start and zone updates that range.",
        "availability clear-day" => "Choose the weekday whose recurring hours should be removed.",
        "availability list" => "Shows one-off windows. Weekly hours are in /availability timetable. Use page to see more.",
        "availability remove" => "Pick one of your one-off windows from the suggestions.",
        "availability who" => "Shows everyone's free and do-not-disturb hours for the day, and when the most people are free.",
        "event list" => "Shows the next date of each event, its status and how many are going.",
        "event show" => "Shows every date of the event, its status and how many are going.",
        "event create" => "Choose a group or mention people, not both. For a repeating event set repeat and until; a weekly one also needs weekdays.",
        "event respond" => "Accept once for a recurring series. Declining or withdrawing affects only the supplied date; other dates stay accepted.",
        "event confirm" => "Only the organizer can confirm. Set all-dates to confirm every upcoming date of a series at once.",
        "event transfer" => "Only the organizer can hand an event over. They stay invited as going.",
        "event cancel" => "Only the organizer can cancel. Pick one date, or set whole-series to cancel every date.",
        "games mark" => "Pick a game from your list, or type at least three letters to search for one. Votes suggest the games members want to play first.",
        "games steam" => "Sign in with Steam on the dashboard to confirm that the account is yours.",
        "games import" => "The game details on your Steam profile must be public. Import again whenever you have new games.",
        "games stats" => "Leave the member out to see your own stats.",
        "games share-stats" => "Turning it off also deletes the saved stats.",
        "game-news create" => "HappyMix makes a channel and a role for the game, and gives you the role.",
        "game-news subscribe" or "game-news unsubscribe" => "Pick one of the games the server already follows.",
        "soundpad panel" => "Only you see the panel, unless an administrator posts it for everyone.",
        "soundpad play" => "The bot has to be in a voice channel first. The sound's price is taken from your coins.",
        "utility add" => "Pick where it lands from the suggestions or type a new name. A video can be added only once.",
        "utility find" => "Leave out what doesn't matter to you. Up to 15 videos are shown.",
        "vote create" => "Write 2 to 10 options separated by ; and set multiple to let people pick several.",
        "vote buy" or "vote play" => "Give the game's name or its Steam store link. People answer with the buttons under the message.",
        "watch show" => "Shows the first 20 titles with the season and episode the group is on.",
        "notify set" => "Pick a group or event from the suggestions. Omitted options keep their current values. Choose a channel or create one named after the group or event; supplying a channel turns notifications on. Set the reminder lead time (0 for the server default) and turn on updates for scheduled, confirmed and canceled dates. For events, inherit returns to the group's settings.",
        "notify show" => "Shows the settings in force and where they come from: the event's own, its group's, or not set up yet.",
        "settings show" => "Check the current server settings before changing channels or notifications.",
        "settings channel" => "Choose a standard text channel where HappyMix can post embeds. Omit the channel with a game selected to inherit the server default.",
        "settings notifications" => "Set the schedule, reminders, map results, match results, and match-start toggles in one command.",
        "dashboard" => "Only you see the button. Sign in there with Discord.",
        "profile" => "Choose what it shows, copy the link or turn it off with Share on your profile page on the dashboard.",
        "guest-invite" => "Choose how many people can join, how long the link works and which channel it opens.",
        "help" => "Run /help for every command, or pick a group or a command as the topic for its details.",
        _ => ""
    };
}
