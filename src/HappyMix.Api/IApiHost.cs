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
}
