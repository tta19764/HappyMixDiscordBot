using System.Runtime.CompilerServices;
using Discord.WebSocket;
using HappyMix.Bot.Services;

namespace HappyMix.Application.Tests.Roles;

public sealed class ChannelRulesTests
{
    [Fact]
    public void AChannelWhoseRulesWereNeverReadHasNone()
    {
        // Discord.Net leaves some channels like this; reading their rules throws, which broke every page that shows roles.
        var channel = (SocketVoiceChannel)RuntimeHelpers.GetUninitializedObject(typeof(SocketVoiceChannel));
        Assert.Throws<InvalidOperationException>(() => channel.PermissionOverwrites.Count(_ => true));
        Assert.Empty(DiscordServerRoles.RoleRules(channel));
    }
}
