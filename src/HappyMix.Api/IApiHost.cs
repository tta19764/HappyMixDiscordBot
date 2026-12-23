namespace HappyMix.Api;

/// <summary>What the API needs from the program that runs it. The bot implements it.</summary>
public interface IApiHost
{
    /// <summary>The time zone of servers that haven't chosen their own.</summary>
    string DefaultTimeZone { get; }

    /// <summary>
    /// The text for a resource key, or for an English message that has one, in the reader's language; the input itself when
    /// there is none.
    /// </summary>
    string Translate(string messageOrKey, params object[] arguments);

    /// <summary>The bot's Discord commands by group, in the reader's language.</summary>
    IReadOnlyList<CommandGroup> Commands(bool administrator);

    /// <summary>The address of a Steam game's wide picture, for games that don't keep it at the usual one; null when there is none.</summary>
    Task<string?> GamePictureAsync(string appId, CancellationToken cancellationToken);
}

/// <param name="Required">Discord doesn't send the command without it.</param>
public sealed record CommandOption(string Name, string Description, bool Required);

/// <param name="Path">Without the slash, for example "group invite".</param>
public sealed record SlashCommand(string Path, string Description, string Details, IReadOnlyList<CommandOption> Options);

public sealed record CommandGroup(string Name, string About, IReadOnlyList<SlashCommand> Commands);
