using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Activity;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Home;

/// <param name="Voice">The channel, when the viewer can see it; otherwise when they were last in voice.</param>
public sealed record ServerMember(ulong UserId, bool Administrator, MemberTier Tier, IReadOnlyList<MemberCardTitle> Titles, MemberCardGame? Game, MemberCardVoice? Voice,
    PresenceState Presence);

/// <summary>Everyone on the server: regulars first when the server wants that, then who is online, then by name.</summary>
/// <param name="ReadsPresence">Without it HappyMix can't tell who is online.</param>
public sealed record ServerMembers(bool ReadsPresence, IReadOnlyList<ServerMember> Members);

public sealed record GetServerMembersQuery(ulong GuildId, ulong ViewerId, string DefaultTimeZone) : IQuery<ServerMembers>;

internal sealed class ServerMembersHandler(ISender sender, IDashboardDiscord discord, IPlayTimelineStore playing, IActivityStore activity, IClock clock)
    : IQueryHandler<GetServerMembersQuery, ServerMembers>
{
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
        var members = people.OrderBy(person => presences.Of(person.Id).State == PresenceState.Offline ? 1 : 0).ThenBy(person => person.Name, StringComparer.CurrentCultureIgnoreCase)
            .Select(person => new ServerMember(person.Id, presences.Of(person.Id).Administrator, membership.Tier(person.Id),
                MemberCards.Titles(board, titles[person.Id], person.Id, clock.UtcNow),
                games.GetValueOrDefault(person.Id) is { } game ? new MemberCardGame(game.Game, game.Started) : null,
                rooms.TryGetValue(person.Id, out string? room) ? new MemberCardVoice(room, null)
                    : last.GetValueOrDefault(person.Id)?.When is { } when ? new MemberCardVoice(null, when) : null,
                presences.Of(person.Id).State));
        return new ServerMembers(presences.Read, membership.Order(members, member => member.UserId).ToArray());
    }
}
