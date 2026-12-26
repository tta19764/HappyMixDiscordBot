using System.Globalization;
using System.Security.Cryptography;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Groups;
using HappyMix.Application.Abstractions.Looks;
using HappyMix.Application.Activity;
using HappyMix.Application.Looks;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Home;

/// <param name="Score">Seconds, messages or a winrate in percent.</param>
/// <param name="Matches">How many matches are behind a winrate.</param>
public sealed record ProfilePlace(int Place, double Score, int Matches);

public sealed record ProfileRanking(LeaderboardKind Kind, ProfilePlace? Week, ProfilePlace? AllTime);

/// <summary>A member's places on the leaderboard; only the categories with one.</summary>
public sealed record GetProfileRankingsQuery(ulong GuildId, ulong UserId, string DefaultTimeZone) : IQuery<IReadOnlyList<ProfileRanking>>;

/// <summary>
/// A profile as anyone with its link sees it. What someone does right now, their groups, birthday and accounts are never in it,
/// nor is anything they hid from the server.
/// </summary>
public sealed record SharedProfile(ProfileShare Share, DashboardServerInfo Server, DashboardPerson Person, MemberCard Card, IReadOnlyList<ProfileRanking> Rankings,
    IReadOnlyList<Look> Looks);

/// <summary>One's own link; null without one.</summary>
public sealed record GetProfileShareQuery(ulong GuildId, ulong UserId) : IQuery<ProfileShare?>;

/// <summary>Makes the link, or changes what it shows.</summary>
public sealed record SaveProfileShareCommand(ulong GuildId, ulong UserId, IReadOnlyList<string> Parts) : ICommand<ProfileShare>;

/// <summary>The link stops working; a later one is different.</summary>
public sealed record RemoveProfileShareCommand(ulong GuildId, ulong UserId) : ICommand;

/// <summary>Null when the link was turned off or the person left the server.</summary>
public sealed record GetSharedProfileQuery(string Token, string DefaultTimeZone) : IQuery<SharedProfile?>;

/// <summary>The server's background or the picture of their own that is behind a shared profile. A Discord banner has a public address instead.</summary>
public sealed record GetSharedPictureQuery(SharedProfile Profile) : IQuery<GroupImage?>;

/// <summary>Posts one's own profile with its link in a channel.</summary>
/// <param name="Parts">What to show; null for what the link shows already, or everything.</param>
public sealed record PostProfileCommand(ulong GuildId, ulong ChannelId, ulong UserId, IReadOnlyList<string>? Parts, string DefaultTimeZone) : ICommand;

/// <summary>One line about a game: its name, the rank and the numbers behind it.</summary>
/// <param name="Picture">The name of the rank's picture, like dota-5; null while unranked.</param>
public sealed record ProfileRank(string Game, string? Picture, string Rank, string? Note);

public static class ProfileShares
{
    /// <summary>Discord roles, titles, ranks in games and places on the leaderboard.</summary>
    public static readonly IReadOnlyList<string> Parts = ["roles", "titles", "stats", "places"];

    private const int TokenBytes = 16, TokenLength = 22;

    internal static string NewToken() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(TokenBytes)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public static bool IsToken(string? text) => text is { Length: TokenLength } && text.All(letter => char.IsAsciiLetterOrDigit(letter) || letter is '-' or '_');

    /// <summary>The ranks in words, as the site writes them.</summary>
    /// <param name="text">Fills a text by its key.</param>
    public static IReadOnlyList<ProfileRank> Ranks(MemberCard card, Func<string, object[], string> text, CultureInfo culture)
    {
        string T(string key, params object[] values) => text(key, values);
        string Number(int value) => value.ToString("N0", culture);
        var ranks = new List<ProfileRank>();
        if (card.Dota is { } dota)
        {
            string rank = dota.Medal is not { } medal ? T("App_Yours_Unranked")
                : $"{T($"Dota_Medal_{medal}")} {(dota.Place is { } place ? "#" + Number(place) : dota.Stars > 0 && medal != 8 ? Number(dota.Stars) : "")}".TrimEnd();
            ranks.Add(new ProfileRank(T("App_Item_dota"), dota.Medal is { } shown ? $"dota-{shown}" : null, rank,
                dota.Wins + dota.Losses > 0 ? T("App_Yours_Month", Number(dota.Wins), Number(dota.Losses)) : null));
        }
        if (card.Cs2 is { } cs2)
            ranks.Add(new ProfileRank(T("App_Item_cs2"), cs2.Level is { } shown ? $"faceit-{shown}" : null,
                cs2.Level is { } level ? T("App_Yours_FaceitLevel", level) : T("App_Yours_FaceitNone"),
                string.Join(", ", new[]
                {
                    cs2.Elo is { } elo ? T("App_Yours_Elo", Number(elo)) : null,
                    cs2.WinRate is { } won ? T("App_Yours_Winrate", won.ToString("0", culture) + "%") : null
                }.OfType<string>()) is { Length: > 0 } note ? note : null));
        if (card.Lol is { } lol)
            ranks.Add(new ProfileRank(T("App_Item_lol"), lol.Tier is null ? null : $"lol-{lol.Tier.ToLowerInvariant()}",
                lol.Tier is null ? T("App_Yours_Unranked") : $"{T($"App_Lol_{lol.Tier}")} {lol.Division}".TrimEnd(),
                lol.Wins + lol.Losses > 0 ? $"{T("App_Yours_Points", Number(lol.Points))}, {T("App_Yours_Season", Number(lol.Wins), Number(lol.Losses))}" : null));
        return ranks;
    }

    /// <summary>The color they chose, the first of two, like #6cb8f2; null without one.</summary>
    public static string? Color(MemberCard card) => card.Color switch
    {
        "sky" => "#6cb8f2", "pink" => "#ee8ec6", "amber" => "#f2b64b", "coral" => "#f2906f", "mint" => "#72ddb4", "violet" => "#afa2ff", var own => own
    };

    /// <summary>The titles in words, best first.</summary>
    public static IEnumerable<string> Titles(MemberCard card, Func<string, object[], string> text) =>
        card.Titles.Select(title => text($"Title_{title.Kind}_{(title.AllTime ? "all" : "week")}", []) + (title.Times > 1 ? $" ×{title.Times}" : ""));
}

internal sealed class ProfileShareHandlers(ISender sender, IDashboardDiscord discord, IProfileShareStore store, ICardPictureStore pictures, IServerBackgroundStore backgrounds,
    IEnumerable<IProfilePublisher> publishers) : IQueryHandler<GetProfileRankingsQuery, IReadOnlyList<ProfileRanking>>, IQueryHandler<GetProfileShareQuery, ProfileShare?>,
    ICommandHandler<SaveProfileShareCommand, ProfileShare>, ICommandHandler<RemoveProfileShareCommand>, IQueryHandler<GetSharedProfileQuery, SharedProfile?>,
    IQueryHandler<GetSharedPictureQuery, GroupImage?>, ICommandHandler<PostProfileCommand>
{
    private static readonly ErrorDescriptor Invalid = new("Share.Invalid", "Card_Invalid");
    private static readonly ErrorDescriptor TooSoon = new("Share.TooSoon", "Combos_TooSoon");
    private static readonly ErrorDescriptor NotPosted = new("Share.Failed", "Combos_Failed");

    public async Task<Result<IReadOnlyList<ProfileRanking>>> Handle(GetProfileRankingsQuery query, CancellationToken cancellationToken)
    {
        var people = await discord.RankedPeopleAsync(query.GuildId, cancellationToken);
        var board = (await sender.Send(new GetLeaderboardQuery(query.GuildId, people, query.DefaultTimeZone), cancellationToken)).Value;
        ProfilePlace? Place(IReadOnlyList<LeaderboardEntry> ranking) => ranking.Index().Where(entry => entry.Item.UserId == query.UserId)
            .Select(entry => new ProfilePlace(entry.Index + 1, entry.Item.Score, entry.Item.Matches)).FirstOrDefault();
        return board.Boards.Select(kind => new ProfileRanking(kind.Kind, Place(kind.Week), Place(kind.AllTime)))
            .Where(ranking => ranking is not { Week: null, AllTime: null }).ToArray();
    }

    public async Task<Result<ProfileShare?>> Handle(GetProfileShareQuery query, CancellationToken cancellationToken) =>
        Result.Success(await store.GetAsync(query.GuildId, query.UserId, cancellationToken));

    public async Task<Result<ProfileShare>> Handle(SaveProfileShareCommand command, CancellationToken cancellationToken) =>
        command.Parts.All(ProfileShares.Parts.Contains)
            ? await store.SaveAsync(new ProfileShare(ProfileShares.NewToken(), command.GuildId, command.UserId, [.. ProfileShares.Parts.Where(command.Parts.Contains)]), cancellationToken)
            : Result.Failure<ProfileShare>(Invalid);

    public async Task<Result> Handle(RemoveProfileShareCommand command, CancellationToken cancellationToken)
    {
        await store.RemoveAsync(command.GuildId, command.UserId, cancellationToken);
        return Result.Success();
    }

    public async Task<Result<SharedProfile?>> Handle(GetSharedProfileQuery query, CancellationToken cancellationToken) =>
        Result.Success(ProfileShares.IsToken(query.Token) && await store.FindAsync(query.Token, cancellationToken) is { } share
            ? await ReadAsync(share, query.DefaultTimeZone, cancellationToken) : null);

    public async Task<Result> Handle(PostProfileCommand command, CancellationToken cancellationToken)
    {
        if (publishers.FirstOrDefault() is not { } publisher)
            return Result.Failure(NotPosted);
        var parts = command.Parts ?? (await store.GetAsync(command.GuildId, command.UserId, cancellationToken))?.Parts ?? ProfileShares.Parts;
        var saved = await Handle(new SaveProfileShareCommand(command.GuildId, command.UserId, parts), cancellationToken);
        if (saved.IsFailure)
            return Result.Failure(saved.Error);
        if (await ReadAsync(saved.Value, command.DefaultTimeZone, cancellationToken) is not { } profile)
            return Result.Failure(NotPosted);
        return await publisher.PublishAsync(new ProfilePost(command.ChannelId, profile, await PictureAsync(profile, cancellationToken)), cancellationToken) switch
        {
            ProfilePosted.Posted => Result.Success(),
            ProfilePosted.TooSoon => Result.Failure(TooSoon),
            _ => Result.Failure(NotPosted)
        };
    }

    public async Task<Result<GroupImage?>> Handle(GetSharedPictureQuery query, CancellationToken cancellationToken) =>
        Result.Success(await PictureAsync(query.Profile, cancellationToken));

    private async Task<GroupImage?> PictureAsync(SharedProfile profile, CancellationToken cancellationToken)
    {
        var (_, guildId, userId, _) = profile.Share;
        return Guid.TryParse(profile.Card.Scene, out var scene) ? await backgrounds.GetAsync(guildId, scene, cancellationToken)
            : profile.Card.Banner is null ? await pictures.GetAsync(guildId, userId, cancellationToken) : null;
    }

    private async Task<SharedProfile?> ReadAsync(ProfileShare share, string defaultZone, CancellationToken cancellationToken)
    {
        // Nobody is the viewer: groups and voice rooms are for members.
        const ulong Guest = 0;
        if (await discord.FindMemberAsync(share.GuildId, share.UserId, cancellationToken: cancellationToken) is not { } member
            || (await sender.Send(new GetMemberCardQuery(share.GuildId, share.UserId, Guest, defaultZone), cancellationToken)).Value is not { } card
            || (await discord.PeopleAsync(share.GuildId, cancellationToken)).GetValueOrDefault(share.UserId) is not { } person)
            return null;
        bool Shows(string part) => share.Parts.Contains(part);
        bool stats = Shows("stats");
        var worn = (await sender.Send(new GetWornLooksQuery(share.GuildId), cancellationToken)).Value;
        return new SharedProfile(share, member.Server, person, card with
        {
            Free = null, Game = null, Voice = null, Groups = [], Mine = null, Rules = null,
            Administrator = card.Administrator && Shows("roles"), Tier = Shows("roles") ? card.Tier : MemberTier.Member, Roles = Shows("roles") ? card.Roles : [],
            Titles = Shows("titles") ? card.Titles : [], Dota = stats ? card.Dota : null, Cs2 = stats ? card.Cs2 : null, Lol = stats ? card.Lol : null
        }, Shows("places") ? (await Handle(new GetProfileRankingsQuery(share.GuildId, share.UserId, defaultZone), cancellationToken)).Value : [],
            worn.GetValueOrDefault(share.UserId) ?? []);
    }
}
