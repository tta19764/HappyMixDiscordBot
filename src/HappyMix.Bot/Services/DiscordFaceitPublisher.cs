using System.Collections.Concurrent;
using System.Globalization;
using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Stats;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Services;

/// <summary>Posts which maps suit a team for a member, in the community language: the team, every map with its numbers and a link to the page.</summary>
internal sealed partial class DiscordFaceitPublisher(DiscordSocketClient discord, IOptions<CommunityDefaults> community, IConfiguration configuration, RankEmojis emojis, TimeProvider clock,
    ILogger<DiscordFaceitPublisher> logger) : IFaceitPublisher
{
    private static readonly TimeSpan Between = TimeSpan.FromSeconds(15);
    private static readonly Color Accent = new(0xFF5500);
    private readonly ConcurrentDictionary<(ulong Guild, ulong User), DateTimeOffset> posted = new();

    public async Task<FaceitPosted> PublishAsync(FaceitMapsPost post, CancellationToken cancellationToken)
    {
        if (discord.ConnectionState != ConnectionState.Connected || discord.GetGuild(post.GuildId)?.GetTextChannel(post.ChannelId) is not { } channel)
            return FaceitPosted.Failed;
        var now = clock.GetUtcNow();
        foreach (var old in posted.Where(item => now - item.Value >= Between))
            posted.TryRemove(old);
        if (!posted.TryAdd((post.GuildId, post.UserId), now))
            return FaceitPosted.TooSoon;
        try
        {
            var icons = await emojis.GetAsync(post.Team.Select(member => member.Profile.Level).OfType<int>().Select(Badge).Distinct(), cancellationToken);
            await channel.SendMessageAsync(components: Message(post, community.Value.LanguageCode, icons, PageUrl(post.GuildId, post.Season)), flags: MessageFlags.ComponentsV2,
                allowedMentions: AllowedMentions.None, options: new RequestOptions { CancelToken = cancellationToken });
            return FaceitPosted.Posted;
        }
        catch (Exception error) when (error is Discord.Net.HttpException or HttpRequestException or TimeoutException)
        {
            posted.TryRemove((post.GuildId, post.UserId), out _);
            LogNotPosted(logger, post.GuildId, post.ChannelId, error);
            return FaceitPosted.Failed;
        }
    }

    internal static MessageComponent Message(FaceitMapsPost post, string language, IReadOnlyDictionary<string, string> icons, string? pageUrl)
    {
        var culture = CultureInfo.GetCultureInfo(language is "uk" or "ru" ? language : "en");
        string T(string key, params object[] values) => NotificationText.Get(language, key, values);
        string Percent(double value) => value.ToString("0", culture) + "%";
        var names = post.Team.ToDictionary(member => member.Profile.FaceitId, member => $"<@{member.UserId}>");

        var container = new ContainerBuilder().WithAccentColor(Accent).AddComponent(new TextDisplayBuilder($"## {T("App_Fc_Team")}"
            + string.Concat(new[]
            {
                post.Season is { } season ? T("App_Season_Faceit", season) : null,
                post.Team.Average(member => (double?)member.Profile.Elo) is { } elo ? T("App_Fc_TeamElo", elo.ToString("N0", culture)) : null
            }.OfType<string>().Select(line => "\n-# " + line))));
        container.AddComponent(new TextDisplayBuilder(string.Join('\n', post.Team.Select(member => $"<@{member.UserId}> · "
            + string.Join(" · ", new[]
            {
                member.Profile.Level is { } level ? (icons.GetValueOrDefault(Badge(level)) is { } icon ? icon + " " : "") + T("App_Yours_FaceitLevel", level) : null,
                member.Profile.Elo is { } own ? T("App_Yours_Elo", own.ToString("N0", culture)) : null
            }.OfType<string>().DefaultIfEmpty(T("App_Yours_FaceitNone")))))));
        container.AddComponent(new SeparatorBuilder(true, SeparatorSpacingSize.Small, null));
        int marked = Faceit.Marked(post.Maps);
        for (int index = 0; index < post.Maps.Count; index++)
        {
            var map = post.Maps[index];
            string mark = index < marked ? $"🟢 {T("App_Fc_Pick")} · " : index >= post.Maps.Count - marked ? $"🔴 {T("App_Fc_Ban")} · " : "";
            container.AddComponent(new TextDisplayBuilder($"{mark}**{Format.Sanitize(map.Name)}** · ≈ {Percent(map.Rating)}\n-# "
                + string.Join(" · ", map.Players.OrderByDescending(player => player.Games).Select(player => names[player.FaceitId] + " "
                    + (player is { Games: > 0, WinRate: { } won } ? $"{Percent(won)} ({player.Games.ToString("N0", culture)})" : T("App_Fc_NoGames"))))));
        }
        container.AddComponent(new SeparatorBuilder(true, SeparatorSpacingSize.Small, null)).AddComponent(new TextDisplayBuilder("-# " + T("App_Fc_PostBy", $"<@{post.UserId}>")));
        var message = new ComponentBuilderV2().AddComponent(container);
        if (pageUrl is not null)
            message.AddComponent(new ActionRowBuilder().WithButton(new ButtonBuilder().WithLabel(T("Polls_OpenDashboard")).WithStyle(ButtonStyle.Link).WithUrl(pageUrl)));
        return message.Build();
    }

    private static string Badge(int level) => $"faceit-{level}";

    private string? PageUrl(ulong guildId, int? season) =>
        configuration.GetValue<bool>("Dashboard:Enabled") && Uri.TryCreate(configuration["Dashboard:PublicUrl"], UriKind.Absolute, out var site) && site.Scheme == Uri.UriSchemeHttps
            ? new Uri(site, $"/app/servers/{guildId}/games/cs2/faceit?season={season?.ToString(CultureInfo.InvariantCulture) ?? SeasonStats.AllTime}").ToString() : null;

    [LoggerMessage(Level = LogLevel.Warning, Message = "FACEIT maps for server {GuildId} were not posted in channel {ChannelId}")]
    private static partial void LogNotPosted(ILogger logger, ulong guildId, ulong channelId, Exception error);
}
