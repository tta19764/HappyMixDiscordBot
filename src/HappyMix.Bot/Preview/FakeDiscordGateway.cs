using System.Text;
using System.Text.Json.Nodes;
using Discord.Net.WebSockets;

namespace HappyMix.Bot.Preview;

/// <summary>
/// A gateway connection that never leaves the process: it says hello, answers identify with READY and the preview
/// server, acknowledges heartbeats, and forwards the world's changes as gateway events.
/// </summary>
internal sealed class FakeDiscordGateway(PreviewWorld world) : IWebSocketClient
{
    private int _sequence;
    private bool _open;

    // The fake only speaks text frames and never drops the connection by itself.
    public event Func<byte[], int, int, Task>? BinaryMessage { add { } remove { } }
    public event Func<string, Task>? TextMessage;
    public event Func<Exception, Task>? Closed { add { } remove { } }

    public void SetHeader(string key, string value) { }
    public void SetCancelToken(CancellationToken cancelToken) { }

    public Task ConnectAsync(string host)
    {
        _open = true;
        world.Dispatch = DispatchAsync;
        _ = Task.Run(() => SendFrameAsync(new JsonObject { ["op"] = 10, ["d"] = new JsonObject { ["heartbeat_interval"] = 41250 } }));
        return Task.CompletedTask;
    }

    public Task DisconnectAsync(int closeCode = 1000)
    {
        _open = false;
        if (world.Dispatch == DispatchAsync)
            world.Dispatch = null;
        return Task.CompletedTask;
    }

    public Task SendAsync(byte[] data, int index, int count, bool isText)
    {
        var frame = JsonNode.Parse(Encoding.UTF8.GetString(data, index, count));
        switch ((int?)frame?["op"])
        {
            case 1: // heartbeat
                _ = Task.Run(() => SendFrameAsync(new JsonObject { ["op"] = 11 }));
                break;
            case 2: // identify
            case 6: // resume: start over, the preview has nothing to replay
                _ = Task.Run(ReadyAsync);
                break;
        }
        return Task.CompletedTask;
    }

    public void Dispose() => DisconnectAsync();

    private async Task ReadyAsync()
    {
        await DispatchAsync("READY", new JsonObject
        {
            ["v"] = 10, ["user"] = PreviewWorld.User(PreviewWorld.BotId), ["session_id"] = "preview-session", ["resume_gateway_url"] = "wss://preview.invalid",
            ["guilds"] = new JsonArray(new JsonObject { ["id"] = PreviewWorld.Id(PreviewWorld.GuildId), ["unavailable"] = true }),
            ["private_channels"] = new JsonArray(), ["relationships"] = new JsonArray(), ["presences"] = new JsonArray(),
            ["application"] = new JsonObject { ["id"] = PreviewWorld.Id(PreviewWorld.BotId), ["flags"] = 0 }
        });
        await DispatchAsync("GUILD_CREATE", world.Guild(withState: true));
    }

    private Task DispatchAsync(string type, JsonNode data) =>
        SendFrameAsync(new JsonObject { ["op"] = 0, ["s"] = Interlocked.Increment(ref _sequence), ["t"] = type, ["d"] = data.DeepClone() });

    private async Task SendFrameAsync(JsonObject frame)
    {
        if (_open && TextMessage is { } handler)
            await handler(frame.ToJsonString());
    }
}
