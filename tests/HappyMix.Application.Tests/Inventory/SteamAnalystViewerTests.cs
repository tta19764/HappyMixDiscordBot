using HappyMix.Infrastructure.Steam;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace HappyMix.Application.Tests.Inventory;

public sealed class SteamAnalystViewerTests
{
    [Theory]
    [InlineData("", false, null)]
    [InlineData("", true, "https://www.steamanalyst.com/embed/3d?c=AB")]
    [InlineData(" pk_3d_x1 ", false, "https://www.steamanalyst.com/embed/3d?c=AB&key=pk_3d_x1")]
    // A secret key never gets into a page.
    [InlineData("sa_live_secret", false, null)]
    [InlineData("sa_live_secret", true, "https://www.steamanalyst.com/embed/3d?c=AB")]
    public void OnlyAPublicKeyIsUsed(string key, bool demo, string? url) =>
        Assert.Equal(url, new SteamAnalystViewer(Options.Create(new SteamAnalystOptions { EmbedKey = key, Demo = demo }), NullLogger<SteamAnalystViewer>.Instance).Url("AB"));
}
