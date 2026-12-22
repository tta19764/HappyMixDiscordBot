using System.Text.Json;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Groups;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Activity;
using HappyMix.Application.Guilds;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Home;

/// <summary>What a member decided about their own card.</summary>
/// <param name="Hidden">Parts nobody else sees, from <see cref="MemberCards.Parts"/>.</param>
/// <param name="Color">From <see cref="MemberCards.Colors"/>; null for the one picked by itself.</param>
public sealed record MemberCardChoices(IReadOnlyList<string> Hidden, string? About, string? Color);

/// <summary>A weekly title (how often, the last week) or an all-time lead held now.</summary>
public sealed record MemberCardTitle(LeaderboardKind Kind, bool AllTime, int Times);

public enum CardFree { Now, Later, NotToday }

/// <param name="At">Hour of the day: until when they are free, or from when. Null for the rest of the day.</param>
public sealed record MemberCardFree(CardFree State, double? At, bool Tomorrow);

public sealed record MemberCardGame(string Name, DateTimeOffset Since);

/// <param name="Room">The voice channel they are in, when the viewer can see it.</param>
/// <param name="Last">When they were last in voice.</param>
public sealed record MemberCardVoice(string? Room, DateTimeOffset? Last);

public sealed record MemberCardGroup(Guid Id, string Name, DateTimeOffset? ImageAt);

/// <summary>
/// The small window about a member. A part is null or empty when there is nothing to show or the member hid it.
/// </summary>
/// <param name="PictureAt">When they last changed the picture on top; null without one.</param>
/// <param name="Groups">Groups the viewer is in too.</param>
/// <param name="Mine">Set on one's own card, which comes with the hidden parts so that they can be tried out.</param>
public sealed record MemberCard(ulong UserId, bool Administrator, MemberTier Tier, string? About, string? Color, DateTimeOffset? PictureAt, IReadOnlyList<MemberCardTitle> Titles,
    MemberCardFree? Free, MemberCardGame? Game, MemberCardVoice? Voice, IReadOnlyList<MemberCardGroup> Groups, HomeDota? Dota, HomeCs2? Cs2, HomeLol? Lol,
    MemberCardChoices? Mine);

public static class MemberCards
{
    public const int MaxAbout = 120;
    public static readonly IReadOnlyList<string> Parts = ["titles", "free", "game", "voice", "groups", "stats"];
    public static readonly IReadOnlyList<string> Colors = ["sky", "mint", "amber", "coral", "pink", "violet"];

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
public sealed record GetMemberCardQuery(ulong GuildId, ulong UserId, ulong ViewerId, string DefaultTimeZone) : IQuery<MemberCard?>;

public sealed record SaveMemberCardCommand(ulong GuildId, ulong UserId, MemberCardChoices Choices) : ICommand<MemberCardChoices>;

internal sealed class MemberCardHandlers(ISender sender, IDashboardDiscord discord, IDashboardPreferenceStore store, IPlayTimelineStore playing,
    IActivityStore activity, IGuildGroupStore groupStore, IAccountLinkStore accountLinks, IGroupImageStore images, ICardPictureStore pictures, IClock clock)
    : IQueryHandler<GetMemberCardQuery, MemberCard?>, ICommandHandler<SaveMemberCardCommand, MemberCardChoices>
{
    private const string Key = "card";
    private static readonly MemberCardChoices Everything = new([], null, null);

    public async Task<Result<MemberCardChoices>> Handle(SaveMemberCardCommand command, CancellationToken cancellationToken)
    {
        var (hidden, about, color) = command.Choices;
        about = about is null ? null : string.Join(' ', about.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (!hidden.All(MemberCards.Parts.Contains) || (color is not null && !MemberCards.Colors.Contains(color)) || about?.Length > MemberCards.MaxAbout)
            return Result.Failure<MemberCardChoices>(new ErrorDescriptor("Card.Invalid", "Card_Invalid"));
        var saved = new MemberCardChoices(hidden.Distinct().ToArray(), about is "" ? null : about, color);
        bool plain = saved is { Hidden.Count: 0, About: null, Color: null };
        await store.SaveAsync(command.GuildId, command.UserId, Key, plain ? null : JsonSerializer.Serialize(saved), cancellationToken);
        return saved;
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
        var card = new MemberCard(userId, member.Administrator, (await sender.Send(new GetMembershipQuery(guildId), cancellationToken)).Value.Tier(userId),
            choices.About, choices.Color, await pictures.StampAsync(guildId, userId, cancellationToken),
            Shows("titles") ? await TitlesAsync(guildId, userId, defaultZone, cancellationToken) : [],
            Shows("free") ? await FreeAsync(guildId, userId, defaultZone, cancellationToken) : null,
            game is null ? null : new MemberCardGame(game.Game, game.Started),
            Shows("voice") ? await VoiceAsync(guildId, userId, viewerId, cancellationToken) : null,
            Shows("groups") ? await GroupsAsync(guildId, userId, viewerId, cancellationToken) : [],
            dota, cs2, lol, mine ? choices : null);
        return Result.Success<MemberCard?>(card);
    }

    private async Task<MemberCardChoices> ChoicesAsync(ulong guildId, ulong userId, CancellationToken cancellationToken)
    {
        try
        {
            return await store.GetAsync(guildId, userId, Key, cancellationToken) is { } json
                && JsonSerializer.Deserialize<MemberCardChoices>(json) is { Hidden: not null } saved ? saved : Everything;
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
