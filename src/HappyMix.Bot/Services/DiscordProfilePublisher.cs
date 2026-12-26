using System.Collections.Concurrent;
using System.Globalization;
using Discord;
using Discord.WebSocket;
using HappyMix.Api;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Home;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Services;

/// <summary>
/// Posts a member's profile in the community language: their background, name, titles, ranks and places on the leaderboard, with a button
/// that opens the whole profile without signing in.
/// </summary>
internal sealed partial class DiscordProfilePublisher(DiscordSocketClient discord, IOptions<CommunityDefaults> community, RankEmojis emojis, IConfiguration configuration,
    TimeProvider clock, ILogger<DiscordProfilePublisher> logger) : IProfilePublisher
{
    private const int RolesShown = 4, TopPlaces = 10;
    /// <summary>Bots may upload 10 MB; the rest of the message needs a little of it.</summary>
    private const int MaxUpload = 9_900_000;
    private static readonly TimeSpan Between = TimeSpan.FromSeconds(15);
    private static readonly Color Accent = new(0x72DDB4);
    private readonly ConcurrentDictionary<(ulong Guild, ulong User), DateTimeOffset> posted = new();

    public async Task<ProfilePosted> PublishAsync(ProfilePost post, CancellationToken cancellationToken)
    {
        var share = post.Profile.Share;
        if (discord.ConnectionState != ConnectionState.Connected || discord.GetGuild(share.GuildId) is not { } guild || guild.GetTextChannel(post.ChannelId) is not { } channel)
            return ProfilePosted.Failed;
        var now = clock.GetUtcNow();
        foreach (var old in posted.Where(item => now - item.Value >= Between))
            posted.TryRemove(old);
        if (!posted.TryAdd((share.GuildId, share.UserId), now))
            return ProfilePosted.TooSoon;
        try
        {
            string language = community.Value.LanguageCode;
            var ranks = ProfileShares.Ranks(post.Profile.Card, (key, values) => NotificationText.Get(language, key, values), Culture(language));
            var icons = await emojis.GetAsync(ranks.Select(rank => rank.Picture).OfType<string>(), cancellationToken);
            string? file = post.Picture is { } picture && picture.Data.Length <= MaxUpload && guild.CurrentUser.GetPermissions(channel).AttachFiles
                ? "background." + picture.ContentType.Split('/')[^1] : null;
            var message = Message(post.Profile, language, icons, file is null ? post.Profile.Card.Banner : "attachment://" + file, PageUrl(share.Token));
            var options = new RequestOptions { CancelToken = cancellationToken };
            if (file is null)
                await channel.SendMessageAsync(components: message, flags: MessageFlags.ComponentsV2, allowedMentions: AllowedMentions.None, options: options);
            else
            {
                using var attachment = new FileAttachment(new MemoryStream(post.Picture!.Data), file);
                await channel.SendFileAsync(attachment, text: null, components: message, flags: MessageFlags.ComponentsV2, allowedMentions: AllowedMentions.None, options: options);
            }
            return ProfilePosted.Posted;
        }
        catch (Exception error) when (error is Discord.Net.HttpException or HttpRequestException or TimeoutException)
        {
            posted.TryRemove((share.GuildId, share.UserId), out _);
            LogNotPosted(logger, share.GuildId, post.ChannelId, error);
            return ProfilePosted.Failed;
        }
    }

    /// <param name="profile">What to show.</param>
    /// <param name="language">The community's.</param>
    /// <param name="icons">Emojis by the names of rank pictures.</param>
    /// <param name="picture">The address of the background; null without one.</param>
    /// <param name="pageUrl">The shared page; null when the site has no public address.</param>
    internal static MessageComponent Message(SharedProfile profile, string language, IReadOnlyDictionary<string, string> icons, string? picture, string? pageUrl)
    {
        var culture = Culture(language);
        string T(string key, params object[] values) => NotificationText.Get(language, key, values);
        var card = profile.Card;
        string name = Format.Sanitize(profile.Person.Name);
        var container = new ContainerBuilder().WithAccentColor(ProfileShares.Color(card) is { } color ? new Color(uint.Parse(color.AsSpan(1), NumberStyles.HexNumber, CultureInfo.InvariantCulture)) : Accent);
        if (picture is not null)
            container.AddComponent(new MediaGalleryBuilder().AddItem(picture, profile.Person.Name, false));

        var head = new List<string> { $"## {name}" };
        if (card.About is { } about)
            head.Add(Format.Sanitize(about));
        var titles = ProfileShares.Titles(card, T).Select(title => "🏆 " + title).ToArray();
        if (titles.Length > 0)
            head.Add(string.Join(" · ", titles));
        head.Add("-# " + string.Join(" · ", card.Roles.Take(RolesShown).Select(role => Format.Sanitize(role.Name)).Prepend($"<@{profile.Person.Id}>")));
        var words = new TextDisplayBuilder(string.Join('\n', head));
        container.AddComponent(Uri.TryCreate(profile.Person.AvatarUrl, UriKind.Absolute, out _)
            ? new SectionBuilder().WithTextDisplay(words).WithAccessory(new ThumbnailBuilder(new UnfurledMediaItemProperties(profile.Person.AvatarUrl), profile.Person.Name, false, null)) : words);

        var facts = ProfileShares.Ranks(card, T, culture).Where(rank => rank.Picture is not null)
            .Select(rank => $"{(icons.GetValueOrDefault(rank.Picture!) is { } icon ? icon + " " : "")}**{rank.Game}** · {rank.Rank}{(rank.Note is null ? "" : $"\n-# {rank.Note}")}").ToList();
        var places = profile.Rankings.Where(ranking => ranking.AllTime?.Place <= TopPlaces).OrderBy(ranking => ranking.AllTime!.Place)
            .Select(ranking => $"{T("App_Prof_Board_" + char.ToLowerInvariant(ranking.Kind.ToString()[0]) + ranking.Kind.ToString()[1..])} **#{ranking.AllTime!.Place}**").ToArray();
        if (places.Length > 0)
            facts.Add($"{T("Lb_Title")}: {string.Join(" · ", places)}");
        if (facts.Count > 0)
            container.AddComponent(new SeparatorBuilder(true, SeparatorSpacingSize.Small, null)).AddComponent(new TextDisplayBuilder(string.Join('\n', facts)));
        var message = new ComponentBuilderV2().AddComponent(container);
        if (pageUrl is not null)
            message.AddComponent(new ActionRowBuilder().WithButton(new ButtonBuilder().WithLabel(T("App_Share_Open")).WithStyle(ButtonStyle.Link).WithUrl(pageUrl)));
        return message.Build();
    }

    private static CultureInfo Culture(string language) => CultureInfo.GetCultureInfo(language is "uk" or "ru" ? language : "en");

    private string? PageUrl(string token) =>
        configuration.GetValue<bool>("Dashboard:Enabled") && Uri.TryCreate(configuration["Dashboard:PublicUrl"], UriKind.Absolute, out var site) && site.Scheme == Uri.UriSchemeHttps
            ? new Uri(site, $"{SharedPages.Path}/{token}").ToString() : null;

    [LoggerMessage(Level = LogLevel.Warning, Message = "A profile for server {GuildId} was not posted in channel {ChannelId}")]
    private static partial void LogNotPosted(ILogger logger, ulong guildId, ulong channelId, Exception error);
}
