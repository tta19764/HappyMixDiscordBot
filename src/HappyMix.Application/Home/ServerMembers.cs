using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Abstractions.Looks;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Activity;
using HappyMix.Application.Live;
using HappyMix.Application.Roles;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Home;

/// <summary>The game someone played most since HappyMix counts it.</summary>
public sealed record FavoriteGame(string Name, string? ImageUrl, long Seconds);

/// <param name="Voice">The channel, when the viewer can see it; otherwise when they were last in voice.</param>
/// <param name="Favorite">Null too when they chose not to show what they play.</param>
/// <param name="VoiceSeconds">In the last days that the page tells, like the messages.</param>
/// <param name="Color">The background of their mini profile, like everything after it.</param>
public sealed record ServerMember(ulong UserId, bool Administrator, MemberTier Tier, IReadOnlyList<RoleBadge> Roles, IReadOnlyList<MemberCardTitle> Titles, MemberCardGame? Game, MemberCardVoice? Voice,
    PresenceState Presence, FavoriteGame? Favorite, long VoiceSeconds, int Messages, HomeDota? Dota, HomeCs2? Cs2, HomeLol? Lol,
    string? Color, string? Color2, bool Full, MemberCardPlace? Place, MemberCardLayout? Layout, DateTimeOffset? PictureAt, string? Banner, string? Scene);

/// <summary>Everyone on the server: regulars first when the server wants that, then who is online, then by name.</summary>
/// <param name="ReadsPresence">Without it HappyMix can't tell who is online.</param>
/// <param name="Days">How far back time in voice and messages are counted.</param>
public sealed record ServerMembers(bool ReadsPresence, int Days, IReadOnlyList<ServerMember> Members);

public sealed record GetServerMembersQuery(ulong GuildId, ulong ViewerId, string DefaultTimeZone) : IQuery<ServerMembers>;

internal sealed class ServerMembersHandler(ISender sender, IDashboardDiscord discord, IPlayTimelineStore playing, IActivityStore activity,
    ILeaderboardStore played, IGameStatsStore stats, GameArtwork artwork, IDashboardPreferenceStore choices,
    ICardPictureStore cardPictures, IServerBackgroundStore backgrounds, IClock clock)
    : IQueryHandler<GetServerMembersQuery, ServerMembers>
{
    private const int Days = 30;

    public async Task<Result<ServerMembers>> Handle(GetServerMembersQuery query, CancellationToken cancellationToken)
    {
        ulong guildId = query.GuildId;
        var people = (await discord.PeopleAsync(guildId, cancellationToken)).Values.Where(person => person is { InServer: true, IsBot: false }).ToArray();
        var games = (await playing.ListNowAsync(people.Select(person => person.Id).ToArray())).ToDictionary(item => item.UserId);
        var membership = (await sender.Send(new GetMembershipQuery(guildId), cancellationToken)).Value;
        var board = (await sender.Send(new GetLeaderboardQuery(guildId, await discord.RankedPeopleAsync(guildId, cancellationToken), query.DefaultTimeZone), cancellationToken)).Value;
        var titles = (await sender.Send(new GetMemberTitlesQuery(guildId, null), cancellationToken)).Value.ToLookup(title => title.UserId);
        var rooms = (await discord.VoiceRoomsAsync(guildId, query.ViewerId, cancellationToken)).SelectMany(room => room.Members.Select(id => (id, room.Name)))
            .DistinctBy(item => item.id).ToDictionary(item => item.id, item => item.Name);
        var last = await activity.LastVoiceAsync(guildId, cancellationToken);
        var presences = await discord.PresencesAsync(guildId, cancellationToken);
        var recent = (await activity.MembersAsync(guildId, clock.UtcNow.AddDays(-Days), cancellationToken)).ToDictionary(total => total.Id);
        var badges = (await sender.Send(new GetRoleBadgesQuery(guildId), cancellationToken)).Value;
        var cards = (await choices.ListAsync(guildId, MemberCardHandlers.Key, cancellationToken)).ToDictionary(item => item.Key, item => MemberCardHandlers.Read(item.Value));
        MemberCardChoices Card(ulong id) => cards.GetValueOrDefault(id) ?? MemberCardHandlers.Everything;
        ulong[] ids = people.Select(person => person.Id).ToArray();
        var stamps = await cardPictures.StampsAsync(guildId, cancellationToken);
        var scenes = (await backgrounds.ListAsync(guildId, cancellationToken)).Select(item => item.Id.ToString()).ToHashSet(StringComparer.OrdinalIgnoreCase);
        // Asked only for those whose banner shows: each question goes to Discord.
        var banners = (await Task.WhenAll(ids.Where(id => Card(id).DiscordBanner).Select(async id => (id, Url: await discord.BannerAsync(id, cancellationToken)))))
            .ToDictionary(item => item.id, item => item.Url);
        var silent = await playing.ListNotSharingAsync();
        var favorites = (await played.GameTimeAsync(ids.Where(id => !silent.Contains(id)).ToArray(), null, cancellationToken))
            .Where(time => time.TopGame is not null).ToDictionary(time => time.UserId);
        var pictures = await artwork.PicturesAsync(games.Values.Select(game => game.Game).Concat(favorites.Values.Select(time => time.TopGame!)), cancellationToken);
        var ranks = new Dictionary<ulong, (HomeDota? Dota, HomeCs2? Cs2, HomeLol? Lol)>();
        foreach (ulong id in await stats.ListSharingAsync(ids))
            ranks[id] = HomeHandlers.Stats((await sender.Send(new GetMyStatsQuery(id), cancellationToken)).Value);
        var members = people.OrderBy(person => presences.Of(person.Id).State == PresenceState.Offline ? 1 : 0).ThenBy(person => person.Name, StringComparer.CurrentCultureIgnoreCase)
            .Select(person => new ServerMember(person.Id, presences.Of(person.Id).Administrator, membership.Tier(person.Id),
                Card(person.Id).Hidden.Contains("roles") ? [] : badges.GetValueOrDefault(person.Id) ?? [], MemberCards.Titles(board, titles[person.Id], person.Id, clock.UtcNow),
                games.GetValueOrDefault(person.Id) is { } game ? new MemberCardGame(game.Game, game.Started, pictures.GetValueOrDefault(GameArtwork.Key(game.Game))) : null,
                rooms.TryGetValue(person.Id, out string? room) ? new MemberCardVoice(room, null)
                    : last.GetValueOrDefault(person.Id)?.When is { } when ? new MemberCardVoice(null, when) : null,
                presences.Of(person.Id).State,
                favorites.GetValueOrDefault(person.Id) is { } top
                    ? new FavoriteGame(top.TopGame!, pictures.GetValueOrDefault(GameArtwork.Key(top.TopGame!)), top.TopSeconds) : null,
                recent.GetValueOrDefault(person.Id)?.VoiceSeconds ?? 0, recent.GetValueOrDefault(person.Id)?.Messages ?? 0,
                ranks.GetValueOrDefault(person.Id).Dota, ranks.GetValueOrDefault(person.Id).Cs2, ranks.GetValueOrDefault(person.Id).Lol,
                Card(person.Id).Color, Card(person.Id).Color2, Card(person.Id).Full, Card(person.Id).Place, Card(person.Id).Layout, stamps.TryGetValue(person.Id, out var changed) ? changed : null,
                banners.GetValueOrDefault(person.Id), Card(person.Id).Scene is { } scene && scenes.Contains(scene) ? scene : null));
        return new ServerMembers(presences.Read, Days, membership.Order(members, member => member.UserId).ToArray());
    }
}
