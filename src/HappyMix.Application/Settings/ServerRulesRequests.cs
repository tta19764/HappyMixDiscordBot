using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Settings;

/// <summary>The numbers a server chose for itself, or the defaults.</summary>
public sealed record GetServerRulesQuery(ulong GuildId) : IQuery<ServerRules>;

internal sealed class ServerRulesHandler(IServerRulesStore rules) : IQueryHandler<GetServerRulesQuery, ServerRules>
{
    public async Task<Result<ServerRules>> Handle(GetServerRulesQuery query, CancellationToken cancellationToken) =>
        Result.Success(await rules.GetAsync(query.GuildId, cancellationToken));
}
