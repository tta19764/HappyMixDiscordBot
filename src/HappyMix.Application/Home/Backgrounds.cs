using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Groups;
using HappyMix.Application.Abstractions.Looks;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Home;

/// <summary>How many backgrounds a server can have, and how long their names can be.</summary>
public static class BackgroundLimits
{
    public const int MaxPerServer = 24, MaxName = 40;
}

/// <param name="Megabytes">The largest picture an administrator can add.</param>
public sealed record BackgroundsPage(IReadOnlyList<ServerBackground> Own, int Megabytes, int Max);

public sealed record GetBackgroundsQuery(ulong GuildId) : IQuery<BackgroundsPage>;

public sealed record AddBackgroundCommand(ulong GuildId, string Name, GroupImage Picture) : ICommand<ServerBackground>;

public sealed record RenameBackgroundCommand(ulong GuildId, Guid Id, string Name) : ICommand;

/// <summary>Profiles that have it go back to their colors or picture.</summary>
public sealed record RemoveBackgroundCommand(ulong GuildId, Guid Id) : ICommand;

internal sealed class BackgroundHandlers(IServerBackgroundStore store, ILookStore looks) : IQueryHandler<GetBackgroundsQuery, BackgroundsPage>,
    ICommandHandler<AddBackgroundCommand, ServerBackground>, ICommandHandler<RenameBackgroundCommand>, ICommandHandler<RemoveBackgroundCommand>
{
    private static readonly ErrorDescriptor BadName = new("Backgrounds.Name", "App_Bg_BadName"), Full = new("Backgrounds.Full", "App_Bg_Full"),
        TooLarge = new("Backgrounds.TooLarge", "App_Bg_TooLarge"), Gone = new("Backgrounds.Gone", "App_Bg_Gone");

    public async Task<Result<BackgroundsPage>> Handle(GetBackgroundsQuery query, CancellationToken cancellationToken) => Result.Success(new BackgroundsPage(
        await store.ListAsync(query.GuildId, cancellationToken), (await looks.GetSettingsAsync(query.GuildId, cancellationToken)).PictureMegabytes, BackgroundLimits.MaxPerServer));

    public async Task<Result<ServerBackground>> Handle(AddBackgroundCommand command, CancellationToken cancellationToken)
    {
        if (Name(command.Name) is not { } name)
            return Result.Failure<ServerBackground>(BadName);
        if (command.Picture.Data.Length > (await looks.GetSettingsAsync(command.GuildId, cancellationToken)).PictureMegabytes * 1024 * 1024)
            return Result.Failure<ServerBackground>(TooLarge);
        if ((await store.ListAsync(command.GuildId, cancellationToken)).Count >= BackgroundLimits.MaxPerServer)
            return Result.Failure<ServerBackground>(Full);
        var added = new ServerBackground(Guid.NewGuid(), name);
        await store.AddAsync(command.GuildId, added, command.Picture, cancellationToken);
        return Result.Success(added);
    }

    public async Task<Result> Handle(RenameBackgroundCommand command, CancellationToken cancellationToken) => Name(command.Name) is not { } name ? Result.Failure(BadName)
        : await store.RenameAsync(command.GuildId, command.Id, name, cancellationToken) ? Result.Success() : Result.Failure(Gone);

    public async Task<Result> Handle(RemoveBackgroundCommand command, CancellationToken cancellationToken)
    {
        await store.RemoveAsync(command.GuildId, command.Id, cancellationToken);
        return Result.Success();
    }

    private static string? Name(string text) => text.Trim() is { Length: > 0 and <= BackgroundLimits.MaxName } name ? name : null;
}
