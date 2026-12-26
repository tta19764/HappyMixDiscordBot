using System.Reflection;
using Discord;
using Discord.WebSocket;

namespace HappyMix.Bot.Services;

/// <summary>
/// Ranks in games as the bot's own application emojis, for shared profiles. A rank's picture is uploaded the first time it is posted;
/// one that can't be is left out.
/// </summary>
internal sealed partial class RankEmojis(DiscordSocketClient discord, ILogger<RankEmojis> logger) : IDisposable
{
    private readonly SemaphoreSlim gate = new(1);
    private Dictionary<string, string>? known;

    public void Dispose() => gate.Dispose();

    /// <summary>Emoji text by the picture's name, like dota-5 or faceit-7.</summary>
    public async Task<IReadOnlyDictionary<string, string>> GetAsync(IEnumerable<string> pictures, CancellationToken cancellationToken)
    {
        var found = new Dictionary<string, string>();
        if (discord.ConnectionState != ConnectionState.Connected)
            return found;
        await gate.WaitAsync(cancellationToken);
        try
        {
            known ??= (await ((IDiscordClient)discord).GetApplicationEmotesAsync()).GroupBy(emote => emote.Name).ToDictionary(group => group.Key, group => group.First().ToString());
            foreach (string picture in pictures)
            {
                if (!known.TryGetValue(Name(picture), out string? emoji))
                {
                    await using var file = Picture(picture);
                    if (file is null)
                        continue;
                    var emote = await ((IDiscordClient)discord).CreateApplicationEmoteAsync(Name(picture), new Image(file), new RequestOptions { CancelToken = cancellationToken });
                    known[Name(picture)] = emoji = emote.ToString();
                }
                found[picture] = emoji;
            }
        }
        catch (Exception error) when (error is Discord.Net.HttpException or HttpRequestException or TimeoutException)
        {
            // The post goes without them, and the next one tries again.
            known = null;
            LogFailed(logger, error);
        }
        finally
        {
            gate.Release();
        }
        return found;
    }

    internal static Stream? Picture(string name) => Assembly.GetExecutingAssembly().GetManifestResourceStream($"HappyMix.Bot.Ranks.{name}.png");

    /// <summary>Emoji names have no dashes.</summary>
    private static string Name(string picture) => "rank_" + picture.Replace('-', '_');

    [LoggerMessage(Level = LogLevel.Warning, Message = "Pictures of ranks couldn't be made into emojis")]
    private static partial void LogFailed(ILogger logger, Exception error);
}
