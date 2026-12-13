using HappyMix.Application.Abstractions.Activity;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Persistence;

/// <summary>The join queue: decisions, temporary members leaving or being removed, and coming back.</summary>
public sealed class SqliteNewcomerStoreTests
{
    private static readonly DateTimeOffset Noon = new(2026, 12, 9, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task JoinersWaitAndAreDecidedOnce()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<INewcomerStore>();
        await store.JoinedAsync(1, 10, "Anna", "anna", null, Noon);
        await store.JoinedAsync(1, 11, "Bob", null, null, Noon.AddMinutes(1));
        await store.JoinedAsync(2, 10, "Anna", "anna", null, Noon);
        Assert.Equal(2, await store.PendingCountAsync(1));

        Assert.True(await store.DecideAsync(1, 10, NewcomerStatus.Regular, 99, Noon.AddHours(1)));
        Assert.False(await store.DecideAsync(1, 10, NewcomerStatus.Temporary, 99, Noon.AddHours(1)));
        Assert.True(await store.DecideAsync(1, 11, NewcomerStatus.Temporary, 99, Noon.AddHours(1)));
        Assert.Equal(0, await store.PendingCountAsync(1));
        var bob = Assert.Single(await store.WaitingAsync(), newcomer => newcomer.GuildId == 1);
        Assert.Equal((11UL, 99UL, true), (bob.UserId, bob.DecidedBy!.Value, bob.Waiting));

        // A temporary member still in the server can be kept after all.
        Assert.True(await store.DecideAsync(1, 11, NewcomerStatus.Regular, 99, Noon.AddHours(2)));
        Assert.Empty(await store.WaitingAsync());
    }

    [Fact]
    public async Task GuestInvitesAreTrackedAndTheirGuestsWaitForVoice()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<INewcomerStore>();
        await store.AddInviteAsync(new TemporaryInvite(1, "abc", 5, 99, Noon, Noon.AddDays(1), 1, 0));
        await store.AddInviteAsync(new TemporaryInvite(1, "many", 5, 99, Noon.AddMinutes(1), null, 0, 3));
        Assert.Equal(["many", "abc"], (await store.InvitesAsync(1)).Select(invite => invite.Code));
        await store.SetInviteUsesAsync(1, "many", 4);
        await store.RemoveInviteAsync(1, "abc");
        Assert.Equal(4, Assert.Single(await store.InvitesAsync(1)).Uses);

        await store.JoinedAsync(1, 10, "Guest", null, null, Noon);
        await store.DecideAsync(1, 10, NewcomerStatus.Temporary, 99, Noon);
        await store.SetWaitForVoiceAsync(1, 10, true);
        Assert.True(Assert.Single(await store.WaitingAsync()).WaitForVoice);
        await store.JoinedAsync(1, 10, "Guest", null, null, Noon.AddDays(1)); // a new join starts over
        Assert.False((await store.GetAsync(1, 10))!.WaitForVoice);
    }

    [Fact]
    public void AJoinIsMatchedToTheGuestInviteItUsed()
    {
        var single = new TemporaryInvite(1, "one", 5, 99, Noon, Noon.AddDays(1), 1, 0);
        var open = new TemporaryInvite(1, "open", 5, 99, Noon, Noon.AddDays(1), 0, 2);
        // A use counted on an invite that's still there.
        Assert.Equal("open", TemporaryInvites.Used([single, open], new Dictionary<string, int> { ["one"] = 0, ["open"] = 3 }, Noon)!.Code);
        // A one-use invite Discord deleted after its last use.
        Assert.Equal("one", TemporaryInvites.Used([single, open], new Dictionary<string, int> { ["open"] = 2 }, Noon)!.Code);
        // Nothing changed, or the invite expired: a normal join.
        Assert.Null(TemporaryInvites.Used([single, open], new Dictionary<string, int> { ["one"] = 0, ["open"] = 2 }, Noon));
        Assert.Null(TemporaryInvites.Used([single], new Dictionary<string, int>(), Noon.AddDays(2)));
    }

    [Fact]
    public async Task TemporaryMembersAreRemovedOrLeaveAndComeBackMarked()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<INewcomerStore>();
        await store.JoinedAsync(1, 10, "Anna", null, null, Noon);
        await store.JoinedAsync(1, 11, "Bob", null, null, Noon);
        await store.JoinedAsync(1, 12, "Cleo", null, null, Noon);
        await store.DecideAsync(1, 10, NewcomerStatus.Temporary, 99, Noon);
        await store.DecideAsync(1, 11, NewcomerStatus.Temporary, 99, Noon);

        await store.FailedAsync(1, 10, "missing-permissions");
        Assert.Equal("missing-permissions", (await store.GetAsync(1, 10))!.Error);
        await store.RemovedAsync(1, 10, Noon.AddMinutes(5));
        await store.LeftAsync(1, 11, Noon.AddMinutes(6));
        await store.LeftAsync(1, 12, Noon.AddMinutes(7));

        var anna = (await store.GetAsync(1, 10))!;
        Assert.Equal((Noon.AddMinutes(5), false, (string?)null), (anna.RemovedAt!.Value, anna.LeftThemself, anna.Error));
        Assert.True((await store.GetAsync(1, 11))!.LeftThemself);
        Assert.Equal(NewcomerStatus.Left, (await store.GetAsync(1, 12))!.Status);
        Assert.Empty(await store.WaitingAsync());
        Assert.False(await store.DecideAsync(1, 10, NewcomerStatus.Regular, 99, Noon));

        await store.JoinedAsync(1, 10, "Anna 2", null, null, Noon.AddDays(1));
        await store.JoinedAsync(1, 12, "Cleo", null, null, Noon.AddDays(1));
        var back = (await store.GetAsync(1, 10))!;
        Assert.Equal((NewcomerStatus.Pending, true, "Anna 2", (DateTimeOffset?)null), (back.Status, back.WasTemporary, back.Name, back.RemovedAt));
        Assert.False((await store.GetAsync(1, 12))!.WasTemporary);
        Assert.Equal(2, await store.PendingCountAsync(1));
    }

    [Fact]
    public async Task ForgettingAMemberDeletesTheirActivity()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var activity = database.Services.GetRequiredService<IActivityStore>();
        await activity.AddVoiceAsync(1, 10, 100, Noon, Noon.AddHours(1));
        await activity.AddMessageAsync(1, 10, 200, Noon);
        await activity.AddMessageAsync(1, 11, 200, Noon);
        await activity.ForgetMemberAsync(1, 10);
        Assert.Equal([11UL], (await activity.MembersAsync(1, null)).Select(total => total.Id));
    }
}
