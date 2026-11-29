using System.Globalization;
using System.Text;
using Discord;
using Discord.WebSocket;
using HappyMix.Application.Esports;
using HappyMix.Domain.Esports;

namespace HappyMix.Bot.Services;

/// <summary>
/// The weekly esports post: one embed per game listing the followed teams' matches day by day, with Discord times that
/// show in each reader's own time zone. Delivery problems are logged, never thrown.
/// </summary>
internal sealed partial class DiscordEsportsWeekPublisher(DiscordSocketClient discord, ILogger<DiscordEsportsWeekPublisher> logger) : IEsportsWeekPublisher
{
    public async Task PublishAsync(ulong guildId, ulong channelId, Esport game, EsportsWeek week, string language, CancellationToken cancellationToken)
    {
        if (discord.GetGuild(guildId)?.GetTextChannel(channelId) is not { } channel)
            return;
        try
        {
            await channel.SendMessageAsync(embed: Build(game, week, language), allowedMentions: AllowedMentions.None,
                options: new RequestOptions { CancelToken = cancellationToken });
        }
        catch (Discord.Net.HttpException error)
        {
            LogNotPosted(logger, guildId, channelId, error);
        }
    }

    internal static Embed Build(Esport game, EsportsWeek week, string language)
    {
        var culture = CultureInfo.GetCultureInfo(language is "uk" or "ru" ? language : "en");
        var zone = TimeZoneInfo.TryFindSystemTimeZoneById(week.TimeZone, out var found) ? found : TimeZoneInfo.Utc;
        var text = new StringBuilder();
        foreach (var day in week.For(game).GroupBy(match => match.BeginAt is { } at ? DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(at, zone).DateTime) : week.Start))
        {
            text.Append("**").Append(culture.TextInfo.ToTitleCase(day.Key.ToString("dddd d MMMM", culture))).Append("**\n");
            foreach (var match in day)
                text.Append(Line(match, language)).Append('\n');
            text.Append('\n');
        }
        string title = NotificationText.Get(language, "Esports_WeekPostTitle", game == Esport.Dota2 ? "Dota 2" : "CS2",
            week.Start.ToString("d MMM", culture), week.End.ToString("d MMM", culture));
        string body = text.Length > 4000 ? text.ToString(0, 3990) + "…" : text.ToString();
        return new EmbedBuilder().WithTitle(title).WithDescription(body.TrimEnd())
            .WithColor(game == Esport.Dota2 ? new Color(0xC23C2A) : new Color(0xDE9B35)).Build();
    }

    /// <summary>"&lt;t:…:f&gt; · **NAVI** vs **Spirit** · PGL Wallachia", with the score when it's over or live.</summary>
    internal static string Line(EsportsMatch match, string language)
    {
        var teams = match.Opponents.Select(opponent => $"**{Format.Sanitize(opponent.Name)}**").ToArray();
        string versus = teams.Length == 2 ? $"{teams[0]} vs {teams[1]}" : Format.Sanitize(match.Name);
        string when = match.BeginAt is { } at ? $"<t:{at.ToUnixTimeSeconds()}:t>" : NotificationText.Get(language, "Esports_WeekTbd");
        string score = match.Results.Count == 2 && (match.IsFinished || match.IsRunning)
            ? " · " + string.Join(":", match.Results.Select(result => result.Score.ToString(CultureInfo.InvariantCulture)))
              + (match.IsRunning ? " · " + NotificationText.Get(language, "Esports_WeekLive") : "")
            : "";
        string league = string.IsNullOrWhiteSpace(match.LeagueName) ? "" : " · " + Format.Sanitize(match.LeagueName);
        return $"{when} · {versus}{score}{league}";
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Weekly esports post for server {GuildId} was not posted in channel {ChannelId}")]
    private static partial void LogNotPosted(ILogger logger, ulong guildId, ulong channelId, Exception error);
}
