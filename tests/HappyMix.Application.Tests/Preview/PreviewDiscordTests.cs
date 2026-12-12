using Discord;
using Discord.WebSocket;
using HappyMix.Bot.Preview;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Preview;

/// <summary>The preview's pretend Discord must keep working with the Discord.Net version in use.</summary>
public sealed class PreviewDiscordTests
{
    [Fact]
    public async Task DiscordNetConnectsToThePretendServerAndEverythingStaysInTheProcess()
    {
        var services = new ServiceCollection();
        var config = new DiscordSocketConfig { GatewayIntents = GatewayIntents.Guilds | GatewayIntents.GuildVoiceStates | GatewayIntents.GuildMembers };
        services.AddPreview(config);
        using var provider = services.BuildServiceProvider();
        var outbox = provider.GetRequiredService<PreviewOutbox>();

        using var client = new DiscordSocketClient(config);
        var ready = new TaskCompletionSource();
        client.Ready += () => { ready.TrySetResult(); return Task.CompletedTask; };
        await client.LoginAsync(TokenType.Bot, PreviewMode.Token);
        await client.StartAsync();
        await ready.Task.WaitAsync(TimeSpan.FromSeconds(15));

        var guild = client.GetGuild(PreviewWorld.GuildId);
        Assert.Equal(PreviewWorld.GuildName, guild.Name);
        Assert.Equal(PreviewWorld.People.Length + 1, guild.Users.Count);
        Assert.Equal(PreviewWorld.People.Count(person => person.Voice is not null), guild.Users.Count(user => user.VoiceChannel is not null));
        Assert.True(guild.CurrentUser.GuildPermissions.ManageRoles);

        var member = await client.Rest.GetGuildUserAsync(PreviewWorld.GuildId, PreviewWorld.People[1].Id);
        Assert.Equal(PreviewWorld.People[1].Name, member.GlobalName);
        Assert.Null(await client.Rest.GetGuildUserAsync(PreviewWorld.GuildId, 1));

        // A role given over REST comes back through the gateway, like on Discord.
        var role = guild.GetRole(PreviewWorld.ExtraRoles[0].Id);
        await guild.GetUser(PreviewWorld.People[1].Id).AddRoleAsync(role);
        for (int wait = 0; wait < 50 && !guild.GetUser(PreviewWorld.People[1].Id).Roles.Contains(role); wait++)
            await Task.Delay(20);
        Assert.Contains(role, guild.GetUser(PreviewWorld.People[1].Id).Roles);

        await guild.GetTextChannel(PreviewWorld.PenaltyChannel).SendMessageAsync($"<@{PreviewWorld.People[1].Id}> hello");
        var dm = await (await client.Rest.GetUserAsync(PreviewWorld.People[2].Id)).CreateDMChannelAsync();
        await dm.SendMessageAsync("psst");
        Assert.Equal(["DM to " + PreviewWorld.People[2].Name, "#penalties"], outbox.All.Select(message => message.Where));
        Assert.Equal("@" + PreviewWorld.People[1].Name + " hello", PreviewOutbox.Readable(outbox.All[1].Content!));
        await client.StopAsync();
    }
}
