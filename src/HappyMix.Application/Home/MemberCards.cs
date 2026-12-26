using System.Text.Json;
using System.Text.RegularExpressions;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Groups;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Abstractions.Looks;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Activity;
using HappyMix.Application.Guilds;
using HappyMix.Application.Live;
using HappyMix.Application.Roles;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Home;

/// <summary>What a member decided about their own card.</summary>
/// <param name="Hidden">Parts nobody else sees, from <see cref="MemberCards.Parts"/>.</param>
/// <param name="Color">From <see cref="MemberCards.Colors"/> or like #a1b2c3; null for the one picked by itself.</param>
/// <param name="Color2">The color it blends into, written the same way.</param>
/// <param name="Full">The picture is behind the whole card instead of only on top.</param>
/// <param name="DiscordBanner">Shows the banner of their Discord profile instead of a picture of their own.</param>
/// <param name="Place">Which part of their own picture shows; null for the middle.</param>
/// <param name="Scene">The id of one of the server's backgrounds. It takes the place of the picture and the colors.</param>
/// <param name="Layout">How the picture fills the mini profile. It goes before <paramref name="Full"/> and <paramref name="Place"/>, which older apps still read.</param>
/// <param name="Wide">The same for the big profile; null to follow <paramref name="Layout"/>.</param>
public sealed record MemberCardChoices(IReadOnlyList<string> Hidden, string? About, string? Color, string? Color2 = null, bool Full = false, bool DiscordBanner = false,
    MemberCardPlace? Place = null, string? Scene = null, MemberCardLayout? Layout = null, MemberCardLayout? Wide = null);

/// <param name="X">0 for the left side of the picture, 1 for the right.</param>
/// <param name="Y">0 for the top, 1 for the bottom.</param>
/// <param name="Zoom">1 fills the place.</param>
public sealed record MemberCardPlace(double X, double Y, double Zoom)
{
    internal bool Valid => X is >= 0 and <= 1 && Y is >= 0 and <= 1 && Zoom is >= 1 and <= 3;
}

/// <summary>The point of a picture that stays as near to the middle as it can, so the same choice fits a frame of any shape.</summary>
/// <param name="X">0 for the left side of the picture, 1 for the right.</param>
/// <param name="Y">0 for the top, 1 for the bottom.</param>
/// <param name="Zoom">1 fills the place.</param>
public sealed record MemberCardSpot(double X, double Y, double Zoom)
{
    internal bool Valid => X is >= 0 and <= 1 && Y is >= 0 and <= 1 && Zoom is >= 1 and <= 4;
}

/// <summary>What is behind the words, under the bright top.</summary>
public enum CardRest
{
    /// <summary>Nothing: the picture ends with the top.</summary>
    None,
    /// <summary>The same picture goes on.</summary>
    Whole,
    /// <summary>The same picture again, blurred.</summary>
    Blur,
    /// <summary>Another part of the picture.</summary>
    Part
}

/// <summary>How one ordinary picture or GIF fills a card.</summary>
/// <param name="Top">The part in the bright top.</param>
/// <param name="Under">The part behind the words, for <see cref="CardRest.Part"/>.</param>
/// <param name="Height">Of the bright top, in percent of the card's width.</param>
/// <param name="Dark">How much the part behind the words is covered, in percent.</param>
public sealed record MemberCardLayout(CardRest Rest, MemberCardSpot Top, MemberCardSpot Under, int Height, int Dark)
{
    internal bool Valid => Enum.IsDefined(Rest) && Top is { Valid: true } && Under is { Valid: true } && Height is >= 15 and <= 120 && Dark is >= 40 and <= 95;
}

/// <summary>What one may put on one's own card here.</summary>
/// <param name="Megabytes">The largest moving picture.</param>
/// <param name="DiscordBanner">The banner of one's Discord profile; null without one.</param>
public sealed record MemberCardRules(bool MovingPictures, int Megabytes, string? DiscordBanner);

/// <summary>A weekly title (how often, the last week) or an all-time lead held now.</summary>
public sealed record MemberCardTitle(LeaderboardKind Kind, bool AllTime, int Times);

public enum CardFree { Now, Later, NotToday }

/// <param name="At">Hour of the day: until when they are free, or from when. Null for the rest of the day.</param>
public sealed record MemberCardFree(CardFree State, double? At, bool Tomorrow);

public sealed record MemberCardGame(string Name, DateTimeOffset Since, string? ImageUrl);

/// <param name="Room">The voice channel they are in, when the viewer can see it.</param>
/// <param name="Last">When they were last in voice.</param>
public sealed record MemberCardVoice(string? Room, DateTimeOffset? Last);

public sealed record MemberCardGroup(Guid Id, string Name, DateTimeOffset? ImageAt);

/// <summary>
/// The small window about a member. A part is null or empty when there is nothing to show or the member hid it.
/// </summary>
/// <param name="PictureAt">When they last changed the picture on top; null without one.</param>
/// <param name="Banner">The address of their Discord banner, when they show that one.</param>
/// <param name="Scene">The server's background they chose; null without one, or when it is gone.</param>
/// <param name="Roles">Discord roles worth showing, highest first; ones for alerts, groups or channels are left out.</param>
/// <param name="Groups">Groups the viewer is in too.</param>
/// <param name="Mine">Set on one's own card, which comes with the hidden parts so that they can be tried out.</param>
/// <param name="Rules">Set on one's own card too.</param>
public sealed record MemberCard(ulong UserId, bool Administrator, MemberTier Tier, string? About, string? Color, string? Color2, bool Full, MemberCardPlace? Place,
    MemberCardLayout? Layout, MemberCardLayout? Wide, DateTimeOffset? PictureAt, string? Banner, string? Scene, IReadOnlyList<RoleBadge> Roles, IReadOnlyList<MemberCardTitle> Titles,
    MemberCardFree? Free, MemberCardGame? Game, MemberCardVoice? Voice, IReadOnlyList<MemberCardGroup> Groups, HomeDota? Dota, HomeCs2? Cs2, HomeLol? Lol,
    MemberCardChoices? Mine, MemberCardRules? Rules);

public static partial class MemberCards
{
    public const int MaxAbout = 120;
    public static readonly IReadOnlyList<string> Parts = ["roles", "titles", "free", "game", "voice", "groups", "stats"];
    public static readonly IReadOnlyList<string> Colors = ["sky", "mint", "amber", "coral", "pink", "violet"];

    internal static bool IsColor(string? color) => color is null || Colors.Contains(color) || Hex().IsMatch(color);

    [GeneratedRegex("^#[0-9a-f]{6}$")]
    private static partial Regex Hex();

    /// <summary>All-time leads first, then weekly titles won in the last two weeks.</summary>
    internal static IReadOnlyList<MemberCardTitle> Titles(Leaderboard board, IEnumerable<MemberTitle> titles, ulong userId, DateTimeOffset now)
    {
        var fresh = DateOnly.FromDateTime(now.UtcDateTime.AddDays(-14));
        var weekly = titles.GroupBy(title => title.Kind).Where(group => group.Max(title => title.WeekStart) >= fresh)
            .Select(group => Enum.TryParse<LeaderboardKind>(group.Key, out var kind) ? new MemberCardTitle(kind, false, group.Count()) : null)
            .OfType<MemberCardTitle>().OrderBy(title => title.Kind);
        return [.. board.AllTimeLeads(userId).Select(kind => new MemberCardTitle(kind, true, 1)), .. weekly];
    }
}

/// <summary>Null when they aren't a person in the server.</summary>
/// <param name="GuildId">The server.</param>
/// <param name="UserId">Whose card.</param>
/// <param name="ViewerId">Who looks at it; 0 for a guest of a shared profile, who sees no voice rooms and groups.</param>
/// <param name="DefaultTimeZone">For members without one.</param>
public sealed record GetMemberCardQuery(ulong GuildId, ulong UserId, ulong ViewerId, string DefaultTimeZone) : IQuery<MemberCard?>;

public sealed record SaveMemberCardCommand(ulong GuildId, ulong UserId, MemberCardChoices Choices) : ICommand<MemberCardChoices>;

/// <summary>For an administrator: takes away someone's picture or banner, and leaves the rest of their card.</summary>
public sealed record RemoveMemberPictureCommand(ulong GuildId, ulong UserId) : ICommand;

internal sealed class MemberCardHandlers(ISender sender, IDashboardDiscord discord, IDashboardPreferenceStore store, IPlayTimelineStore playing,
    IActivityStore activity, IGuildGroupStore groupStore, IAccountLinkStore accountLinks, IGroupImageStore images, ICardPictureStore pictures, IServerBackgroundStore backgrounds, ILookStore looks, GameArtwork artwork, IClock clock)
    : IQueryHandler<GetMemberCardQuery, MemberCard?>, ICommandHandler<SaveMemberCardCommand, MemberCardChoices>,
    ICommandHandler<RemoveMemberPictureCommand>
{
    internal const string Key = "card";
    internal static readonly MemberCardChoices Everything = new([], null, null);

    public async Task<Result<MemberCardChoices>> Handle(SaveMemberCardCommand command, CancellationToken cancellationToken)
    {
        var choices = command.Choices;
        string? about = choices.About is { } text ? string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)) : null;
        if (!choices.Hidden.All(MemberCards.Parts.Contains) || !MemberCards.IsColor(choices.Color) || !MemberCards.IsColor(choices.Color2)
            || about?.Length > MemberCards.MaxAbout || choices.Place is { Valid: false }
            || choices.Layout is { Valid: false } || choices.Wide is { Valid: false }
            || choices.Scene is not null && await SceneAsync(command.GuildId, choices.Scene, cancellationToken) is null)
            return Result.Failure<MemberCardChoices>(new ErrorDescriptor("Card.Invalid", "Card_Invalid"));
        return await SaveAsync(command.GuildId, command.UserId, choices with { Hidden = choices.Hidden.Distinct().ToArray(), About = about is "" ? null : about }, cancellationToken);
    }

    public async Task<Result> Handle(RemoveMemberPictureCommand command, CancellationToken cancellationToken)
    {
        await pictures.SetAsync(command.GuildId, command.UserId, null, cancellationToken);
        var choices = await ChoicesAsync(command.GuildId, command.UserId, cancellationToken);
        await SaveAsync(command.GuildId, command.UserId, choices with { DiscordBanner = false, Full = false, Place = null, Layout = null, Wide = null }, cancellationToken);
        return Result.Success();
    }

    private async Task<MemberCardChoices> SaveAsync(ulong guildId, ulong userId, MemberCardChoices choices, CancellationToken cancellationToken)
    {
        bool plain = choices is { Hidden.Count: 0, About: null, Color: null, Color2: null, Full: false, DiscordBanner: false, Place: null, Scene: null, Layout: null, Wide: null };
        await store.SaveAsync(guildId, userId, Key, plain ? null : JsonSerializer.Serialize(choices), cancellationToken);
        return choices;
    }

    public async Task<Result<MemberCard?>> Handle(GetMemberCardQuery query, CancellationToken cancellationToken)
    {
        var (guildId, userId, viewerId, defaultZone) = query;
        if (await discord.FindMemberAsync(guildId, userId, cancellationToken: cancellationToken) is not { } member
            || (await discord.PeopleAsync(guildId, cancellationToken)).GetValueOrDefault(userId) is not { InServer: true, IsBot: false })
            return Result.Success<MemberCard?>(null);
        var choices = await ChoicesAsync(guildId, userId, cancellationToken);
        bool mine = userId == viewerId;
        bool Shows(string part) => mine || !choices.Hidden.Contains(part);

        var (dota, cs2, lol) = Shows("stats") ? HomeHandlers.Stats((await sender.Send(new GetMyStatsQuery(userId), cancellationToken)).Value) : default;
        // Nothing comes back for someone who chose not to show what they play.
        var game = Shows("game") ? await playing.GetNowAsync(userId) : null;
        // Asked only when it can show: each question goes to Discord.
        string? banner = mine || choices.DiscordBanner ? await discord.BannerAsync(userId, cancellationToken) : null;
        var settings = mine ? await looks.GetSettingsAsync(guildId, cancellationToken) : null;
        string? scene = await SceneAsync(guildId, choices.Scene, cancellationToken);
        var card = new MemberCard(userId, member.Administrator, (await sender.Send(new GetMembershipQuery(guildId), cancellationToken)).Value.Tier(userId),
            choices.About, choices.Color, choices.Color2, choices.Full, choices.Place, choices.Layout, choices.Wide, await pictures.StampAsync(guildId, userId, cancellationToken),
            choices.DiscordBanner ? banner : null, scene,
            Shows("roles") ? (await sender.Send(new GetRoleBadgesQuery(guildId), cancellationToken)).Value.GetValueOrDefault(userId) ?? [] : [],
            Shows("titles") ? await TitlesAsync(guildId, userId, defaultZone, cancellationToken) : [],
            Shows("free") ? await FreeAsync(guildId, userId, defaultZone, cancellationToken) : null,
            game is null ? null : new MemberCardGame(game.Game, game.Started,
                (await artwork.PicturesAsync([game.Game], cancellationToken)).GetValueOrDefault(GameArtwork.Key(game.Game))),
            viewerId != 0 && Shows("voice") ? await VoiceAsync(guildId, userId, viewerId, cancellationToken) : null,
            viewerId != 0 && Shows("groups") ? await GroupsAsync(guildId, userId, viewerId, cancellationToken) : [],
            dota, cs2, lol, mine ? choices with { Scene = scene } : null,
            settings is null ? null : new MemberCardRules(settings.MovingPictures, settings.PictureMegabytes, banner));
        return Result.Success<MemberCard?>(card);
    }

    /// <summary>Null when there is no such background any more.</summary>
    private async Task<string?> SceneAsync(ulong guildId, string? scene, CancellationToken cancellationToken) => 
        Guid.TryParse(scene, out var id) && (await backgrounds.ListAsync(guildId, cancellationToken)).Any(item => item.Id == id) ? id.ToString() : null;

    private async Task<MemberCardChoices> ChoicesAsync(ulong guildId, ulong userId, CancellationToken cancellationToken) =>
        Read(await store.GetAsync(guildId, userId, Key, cancellationToken));

    internal static MemberCardChoices Read(string? json)
    {
        try
        {
            return json is not null && JsonSerializer.Deserialize<MemberCardChoices>(json) is { Hidden: not null } saved ? saved : Everything;
        }
        catch (JsonException)
        {
            return Everything;
        }
    }

    private async Task<IReadOnlyList<MemberCardTitle>> TitlesAsync(ulong guildId, ulong userId, string defaultZone, CancellationToken cancellationToken)
    {
        var people = await discord.RankedPeopleAsync(guildId, cancellationToken);
        var board = (await sender.Send(new GetLeaderboardQuery(guildId, people, defaultZone), cancellationToken)).Value;
        return MemberCards.Titles(board, (await sender.Send(new GetMemberTitlesQuery(guildId, userId), cancellationToken)).Value, userId, clock.UtcNow);
    }

    private async Task<MemberCardFree?> FreeAsync(ulong guildId, ulong userId, string defaultZone, CancellationToken cancellationToken)
    {
        async Task<(MembersAvailability Board, IReadOnlyList<(double Start, double End)> Spans)> DayAsync(DateOnly? date)
        {
            var board = (await sender.Send(new GetMembersAvailabilityQuery(guildId, [userId], date, defaultZone), cancellationToken)).Value;
            return (board, board.Rows.SelectMany(row => row.Ranges).Where(range => !range.Tentative)
                .Select(range => (GroupAvailabilityBoard.StartHours(range), GroupAvailabilityBoard.EndHours(range))).ToArray());
        }
        var (today, spans) = await DayAsync(null);
        double now = TimeZoneInfo.ConvertTime(clock.UtcNow, LocalTimes.FindZone(today.TimeZone) ?? TimeZoneInfo.Utc).TimeOfDay.TotalHours;
        if (Free(spans, now) is { } found)
            return found;
        var (tomorrow, next) = await DayAsync(today.Today.AddDays(1));
        if (next.Count > 0)
            return new MemberCardFree(CardFree.Later, next.Min(span => span.Start), true);
        return today.Rows.Concat(tomorrow.Rows).Any(row => row.HasData) ? new MemberCardFree(CardFree.NotToday, null, false) : null;
    }

    /// <summary>Free now or later on the same day. Spans that touch count as one.</summary>
    internal static MemberCardFree? Free(IEnumerable<(double Start, double End)> spans, double now)
    {
        double? until = null;
        foreach (var (start, end) in spans.Where(span => span.End > now).OrderBy(span => span.Start))
        {
            if (start > (until ?? now))
                return until is { } done ? new MemberCardFree(CardFree.Now, done, false) : new MemberCardFree(CardFree.Later, start, false);
            until = Math.Max(until ?? end, end);
        }
        return until is { } last ? new MemberCardFree(CardFree.Now, last >= 24 ? null : last, false) : null;
    }

    private async Task<MemberCardVoice?> VoiceAsync(ulong guildId, ulong userId, ulong viewerId, CancellationToken cancellationToken)
    {
        if ((await discord.VoiceRoomsAsync(guildId, viewerId, cancellationToken)).FirstOrDefault(room => room.Members.Contains(userId)) is { } room)
            return new MemberCardVoice(room.Name, null);
        return (await activity.LastVoiceAsync(guildId, cancellationToken)).GetValueOrDefault(userId)?.When is { } last ? new MemberCardVoice(null, last) : null;
    }

    private async Task<IReadOnlyList<MemberCardGroup>> GroupsAsync(ulong guildId, ulong userId, ulong viewerId, CancellationToken cancellationToken)
    {
        var links = await accountLinks.LoadAsync(guildId);
        var stamps = await images.StampsAsync(guildId, cancellationToken: cancellationToken);
        return (await groupStore.ListAsync(guildId)).Where(group => links.Includes(group.Members, userId) && links.Includes(group.Members, viewerId))
            .OrderBy(group => group.Name, StringComparer.CurrentCultureIgnoreCase)
            .Select(group => new MemberCardGroup(group.Id, group.Name, stamps.TryGetValue(group.Id, out var at) ? at : null)).ToArray();
    }
}
