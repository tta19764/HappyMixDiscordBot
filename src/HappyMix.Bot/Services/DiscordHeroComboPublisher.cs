using System.Collections.Concurrent;
using System.Globalization;
using System.Text;
using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Stats;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Services;

/// <summary>
/// Posts hero combos for a member, in the community language: the heroes' pictures, their icons and positions, the numbers
/// and a link to the page. One combo alone also gets every hero's and every pair's own numbers.
/// </summary>
internal sealed partial class DiscordHeroComboPublisher(DiscordSocketClient discord, IOptions<CommunityDefaults> community, HeroEmojis emojis, IConfiguration configuration,
    TimeProvider clock, ILogger<DiscordHeroComboPublisher> logger) : IHeroComboPublisher
{
    /// <summary>Discord allows 4,000 characters in all texts of such a message.</summary>
    internal const int TextLimit = 3900;
    private const int PicturedCombos = 3;
    private static readonly TimeSpan Between = TimeSpan.FromSeconds(15);
    private static readonly Color Accent = new(0xF2906F);
    private readonly ConcurrentDictionary<(ulong Guild, ulong User), DateTimeOffset> posted = new();

    public async Task<ComboPosted> PublishAsync(HeroComboPost post, CancellationToken cancellationToken)
    {
        if (discord.ConnectionState != ConnectionState.Connected || discord.GetGuild(post.GuildId)?.GetTextChannel(post.ChannelId) is not { } channel)
            return ComboPosted.Failed;
        var now = clock.GetUtcNow();
        foreach (var old in posted.Where(item => now - item.Value >= Between))
            posted.TryRemove(old);
        if (!posted.TryAdd((post.GuildId, post.UserId), now))
            return ComboPosted.TooSoon;
        try
        {
            var icons = await emojis.GetAsync(post.Combos.SelectMany(combo => combo.Heroes).Select(hero => (hero.Hero.HeroId, hero.Hero.Image)), cancellationToken);
            var positions = await emojis.GetPositionsAsync(cancellationToken);
            await channel.SendMessageAsync(components: Message(post, community.Value.LanguageCode, icons, positions, PageUrl(post.GuildId)),
                flags: MessageFlags.ComponentsV2, allowedMentions: AllowedMentions.None, options: new RequestOptions { CancelToken = cancellationToken });
            return ComboPosted.Posted;
        }
        catch (Exception error) when (error is Discord.Net.HttpException or HttpRequestException or TimeoutException)
        {
            posted.TryRemove((post.GuildId, post.UserId), out _);
            LogNotPosted(logger, post.GuildId, post.ChannelId, error);
            return ComboPosted.Failed;
        }
    }

    internal static MessageComponent Message(HeroComboPost post, string language, IReadOnlyDictionary<int, string> icons, IReadOnlyDictionary<int, string> positions, string? pageUrl)
    {
        var culture = CultureInfo.GetCultureInfo(language is "uk" or "ru" ? language : "en");
        string T(string key, params object[] values) => NotificationText.Get(language, key, values);
        string Number(int value) => value.ToString("N0", culture);
        string Percent(double value) => value.ToString("0.0", culture) + "%";
        string Icon(ComboHero hero) => icons.GetValueOrDefault(hero.Hero.HeroId) is { } icon ? icon + " " : "";
        string Position(ComboHero hero) => (positions.GetValueOrDefault(hero.Position) is { } icon ? icon + " " : "") + T($"App_Meta_Pos_{hero.Position}");
        string Numbers(HeroCombo combo)
        {
            var text = new StringBuilder();
            text.Append(culture, $"**{(combo.Pair is null ? "≈ " : "")}{Percent(combo.WinRate)}** {T(combo.Pair is null ? "App_Cb_Estimate" : "App_Cb_WinRate")}");
            text.Append(" · ").Append(T("App_Cb_Synergy", (combo.Synergy > 0 ? "+" : "") + combo.Synergy.ToString("0.0", culture)));
            text.Append(" · ").Append(combo.Pair is { } own ? T("App_Cb_WonOf", Number(own.Wins), Number(own.Games)) : T("App_Cb_LeastGames", Number(combo.Games)));
            if (combo.Pair is { } pair && pair.Lanes >= HeroCombos.LeastLanes)
                text.Append('\n').Append(Lane(pair, T));
            return text.ToString();
        }

        bool single = post.Combos.Count == 1;
        var scope = new List<string> { T($"Meta_Rank_{post.Filter.Rank}") };
        if (!single)
        {
            scope.AddRange(post.Filter.Roles.Order().Select(role => T($"App_Meta_Pos_{role}")));
            scope.Add(T($"App_Cb_Sort_{char.ToLowerInvariant(post.Filter.Sort.ToString()[0])}{post.Filter.Sort.ToString()[1..]}"));
            scope.Add(T("App_Cb_LeastGames", Number(post.Games)));
        }
        string head = $"## {T(single ? "App_Cb_PostOne" : "App_Cb_PostMany")}\n-# {string.Join(" · ", scope)}";
        string foot = "-# " + T("App_Cb_PostBy", $"<@{post.UserId}>", post.Pairs.Since.ToString("d MMMM", culture));
        int left = TextLimit - head.Length - foot.Length;

        var container = new ContainerBuilder().WithAccentColor(Accent).AddComponent(new TextDisplayBuilder(head));
        // A long list with big pictures of everyone would fill the channel, so there only the first combo has them.
        bool pictured = post.Combos.Count <= PicturedCombos;
        void Pictures(HeroCombo combo)
        {
            var gallery = new MediaGalleryBuilder();
            foreach (var hero in combo.Heroes.Where(hero => Uri.TryCreate(hero.Hero.Image, UriKind.Absolute, out _)))
                gallery.AddItem(hero.Hero.Image, hero.Hero.Name, false);
            if (gallery.Items.Count > 0)
                container.AddComponent(gallery);
        }
        if (single || !pictured)
            Pictures(post.Combos[0]);

        void Add(string text)
        {
            if (text.Length > left)
                return;
            left -= text.Length;
            container.AddComponent(new TextDisplayBuilder(text));
        }
        if (single)
        {
            var combo = post.Combos[0];
            Add(string.Join('\n', combo.Heroes.Select(hero =>
            {
                var games = post.Pairs.Pairs.Where(pair => pair.One == hero.Hero.HeroId || pair.Other == hero.Hero.HeroId).ToArray();
                string rate = Percent(games.Sum(pair => (double)pair.Wins) * 100 / Math.Max(1, games.Sum(pair => (double)pair.Games)));
                return $"### {Icon(hero)}{Format.Sanitize(hero.Hero.Name)}\n{Position(hero)} · {T("App_Cb_WithAnyone", rate)}"
                    + $" · [STRATZ]({DotaBuilds.Stratz(hero.Hero.HeroId)}) · [D2PT]({DotaBuilds.ProTracker(hero.Hero.Name)})";
            })));
            container.AddComponent(new SeparatorBuilder(true, SeparatorSpacingSize.Small, null));
            Add(Numbers(combo));
            if (combo.Pair is null)
            {
                var ids = combo.Heroes.ToDictionary(hero => hero.Hero.HeroId);
                Add(string.Join('\n', post.Pairs.Pairs.Where(pair => ids.ContainsKey(pair.One) && ids.ContainsKey(pair.Other)).OrderByDescending(pair => (double)pair.Wins / pair.Games)
                    .Select(pair => $"{Name(ids[pair.One])} + {Name(ids[pair.Other])} · **{Percent(pair.Wins * 100.0 / pair.Games)}** · {T("App_Cb_Games", Number(pair.Games))}")
                    .Prepend(T("App_Cb_PostPairs"))));
                string Name(ComboHero hero) => Icon(hero) is { Length: > 0 } icon ? icon.TrimEnd() : Format.Sanitize(hero.Hero.Name);
            }
        }
        else
        {
            for (int index = 0; index < post.Combos.Count; index++)
            {
                var combo = post.Combos[index];
                string text = $"### {index + 1}. {string.Join(" + ", combo.Heroes.Select(hero => $"{Icon(hero)}{Format.Sanitize(hero.Hero.Name)}"))}\n"
                    + $"-# {string.Join(" + ", combo.Heroes.Select(Position))}\n{Numbers(combo)}";
                // The list ends where the message is full; a shorter one later would have a wrong place.
                if (text.Length > left)
                    break;
                Add(text);
                if (pictured)
                    Pictures(combo);
            }
        }
        container.AddComponent(new SeparatorBuilder(true, SeparatorSpacingSize.Small, null)).AddComponent(new TextDisplayBuilder(foot));
        var message = new ComponentBuilderV2().AddComponent(container);
        if (pageUrl is not null)
            message.AddComponent(new ActionRowBuilder().WithButton(new ButtonBuilder().WithLabel(T("Polls_OpenDashboard")).WithStyle(ButtonStyle.Link).WithUrl(pageUrl)));
        return message.Build();
    }

    /// <summary>The same words as on the page: usually won or lost from 5 percent points apart.</summary>
    private static string Lane(HeroPair pair, Func<string, object[], string> text)
    {
        double won = pair.LaneWins * 100.0 / pair.Lanes, lost = pair.LaneLosses * 100.0 / pair.Lanes;
        int wins = (int)Math.Round(won, MidpointRounding.AwayFromZero), losses = (int)Math.Round(lost, MidpointRounding.AwayFromZero);
        return text(won - lost >= 5 ? "App_Cb_LaneGood" : lost - won >= 5 ? "App_Cb_LaneBad" : "App_Cb_LaneEven", [wins, Math.Max(0, 100 - wins - losses), losses]);
    }

    private string? PageUrl(ulong guildId) =>
        configuration.GetValue<bool>("Dashboard:Enabled") && Uri.TryCreate(configuration["Dashboard:PublicUrl"], UriKind.Absolute, out var site) && site.Scheme == Uri.UriSchemeHttps
            ? new Uri(site, $"/app/servers/{guildId}/games/dota-2/combos").ToString() : null;

    [LoggerMessage(Level = LogLevel.Warning, Message = "Hero combos for server {GuildId} were not posted in channel {ChannelId}")]
    private static partial void LogNotPosted(ILogger logger, ulong guildId, ulong channelId, Exception error);
}
