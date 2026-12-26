using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Roles;
using HappyMix.Application.Roles;
using HappyMix.Application.Tests.Api;
using static HappyMix.Application.Tests.Api.ApiFixture;
using static HappyMix.Application.Tests.Roles.FakeServerRoles;

namespace HappyMix.Application.Tests.Roles;

public sealed class RoleOrderTests
{
    private const ulong Timeout = 1UL << 40, Nicknames = 1UL << 27, Everyone = Server;
    private static readonly CultureInfo Plain = CultureInfo.InvariantCulture;
    private const string Base = "/api/v1/servers/100/roles";

    /// <summary>Checks an order of roles 10, 11, 12… that stand in this order now. Member 1 owns the server; the others start at 2.</summary>
    private static RoleOrderCheck Check(ulong[] rights, ulong[] order, ulong[][] has, bool complete = true, ulong everyone = View)
    {
        var roles = rights.Select((right, index) => Role(10 + (ulong)index, "Role " + index, 40 - index, right));
        var census = new RoleCensus(Everyone, 1, BotUser, [Role(BotRole, "HappyMix", 50, Administrator) with { Origin = RoleOrigin.App }, .. roles, Role(Everyone, "@everyone", -1, everyone)],
            [new RoleHolder(BotUser, "HappyMix", true, [BotRole]), .. has.Select((own, index) => new RoleHolder(1 + (ulong)index, "User", false, own))], complete);
        var notes = new RoleNotes(new Dictionary<ulong, bool>(), new Dictionary<ulong, ulong>(), new HashSet<string>(), []);
        return RoleOrder.Check(new RoleBook(census, notes, Array.Empty<ulong>().ToLookup(id => id, _ => new RoleUse(RoleUseKind.Shop, null))), [BotRole, .. order]);
    }

    [Theory]
    [InlineData(Kick), InlineData(Ban), InlineData(Timeout), InlineData(Nicknames), InlineData(Administrator)]
    public void NobodyIsLiftedOverAModeratorOrDroppedBelowOne(ulong right)
    {
        // 2 is a moderator, 3 has only the label.
        Assert.Equal([new RoleClash(10, 11)], Check([right, 0], [11, 10], [[], [10], [11]]).Clashes);
        Assert.Equal([new RoleClash(10, 11)], Check([0, right], [11, 10], [[], [11], [10]]).Clashes);
        // Nobody has the label: only an administrator loses something, the label they could give and change.
        Assert.Equal(right != Administrator, Check([right, 0], [11, 10], [[], [10]]).Allowed);
        // Nobody has the role with power.
        Assert.True(Check([right, 0], [11, 10], [[], [], [11]]).Allowed);
    }

    [Fact]
    public void PowerComesFromOneRoleAndHeightFromAnother()
    {
        // 2 kicks thanks to role 12 but stands at 10, so what matters is 10.
        Assert.Equal([new RoleClash(10, 11)], Check([0, 0, Kick], [11, 10, 12], [[], [10, 12], [11]]).Clashes);
        // Role 12 crosses a label below their height: they still reach everybody they did.
        Assert.True(Check([0, 0, Kick], [10, 12, 11], [[], [10, 12], [11]]).Allowed);
        // Their second role takes over as the highest one.
        Assert.Equal([new RoleClash(11, 12)], Check([0, 0, Kick], [12, 10, 11], [[], [12], [11]]).Clashes);
        // 3 shares their highest role, so they can't be kicked until another role of the moderator rises above it.
        Assert.Equal([new RoleClash(10, 11)], Check([0, Kick], [11, 10], [[], [10, 11], [10]]).Clashes);
    }

    [Fact]
    public void WhoManagesRolesKeepsTheSameRolesBelow()
    {
        // Nobody else is there, but the manager would reach role 10, or lose role 12.
        Assert.Equal([new RoleClash(10, 11)], Check([0, ManageRoles, 0], [11, 10, 12], [[], [11]]).Clashes);
        Assert.Equal([new RoleClash(11, 12)], Check([0, ManageRoles, 0], [10, 12, 11], [[], [11]]).Clashes);
        Assert.True(Check([0, 0, ManageRoles, 0, 0], [11, 10, 12, 14, 13], [[], [12]]).Allowed);
    }

    [Fact]
    public void TheOwnerIsAboveTheOrderAndAdministratorsAreNot()
    {
        // The owner acts on everybody and nobody acts on them, whatever roles they have.
        Assert.True(Check([Administrator, 0], [11, 10], [[10], [11]]).Allowed);
        Assert.True(Check([Kick, 0], [11, 10], [[11], [10]]).Allowed);
        // An administrator is held back by the order like anybody else, also by another administrator.
        Assert.False(Check([Administrator, Administrator], [11, 10], [[], [10], [11]]).Allowed);
        // Below the height of all who have power, their roles move freely.
        Assert.True(Check([Administrator, Timeout, 0], [10, 12, 11], [[], [10, 11], [10, 12]]).Allowed);
        // HappyMix and other bots count too: 2 stands for one here.
        Assert.False(Check([0, Administrator], [11, 10], [[], [11], [10]]).Allowed);
    }

    [Fact]
    public void WithoutAllMembersOnlyWhatIsBelowEveryPowerMoves()
    {
        ulong[] rights = [0, 0, Kick, 0, 0];
        Assert.True(Check(rights, [10, 11, 12, 14, 13], [[]], complete: false).Allowed);
        // The known members would allow both, but somebody unknown may be a moderator with role 10 or 11.
        Assert.Equal((false, 12UL), (Check(rights, [10, 12, 11, 13, 14], [[]], complete: false).Allowed, Check(rights, [10, 12, 11, 13, 14], [[]], complete: false).Under));
        Assert.Equal([new RoleClash(12, 13)], Check(rights, [10, 11, 13, 12, 14], [[]], complete: false).Clashes);
        Assert.False(Check(rights, [11, 10, 12, 13, 14], [[]], complete: false).Allowed);
        // When everybody may rename others, no place is safe.
        Assert.Equal(Everyone, Check([0, 0], [11, 10], [[]], complete: false, everyone: Nicknames).Under);
        Assert.True(Check([0, 0], [11, 10], [[]], complete: false).Allowed);
    }

    [Theory]
    // Two roles swap their places; the others aren't touched.
    [InlineData("10:4 11:3 12:2 13:1", "10 12 11 13", 9, "11:2 12:3")]
    // Roles that share a place stand by id, so an order that follows ids changes nothing.
    [InlineData("10:1 11:1 12:1", "10 11 12", 9, "")]
    [InlineData("10:1 11:1 12:1", "12 10 11", 9, "12:2")]
    [InlineData("10:2 11:1 12:1", "11 12 10", 9, "10:1 11:2 12:2")]
    // Little room below HappyMix's role.
    [InlineData("10:1 11:1", "11 10", 3, "11:2")]
    [InlineData("10:1 11:1", "11 10", 2, null)]
    public void RolesTakeEachOthersPlaces(string now, string order, int limit, string? changes)
    {
        var places = RoleOrder.Places(now.Split(' ').Select(item => item.Split(':')).ToDictionary(item => ulong.Parse(item[0], Plain), item => int.Parse(item[1], Plain)),
            order.Split(' ').Select(id => ulong.Parse(id, Plain)).ToArray(), limit);
        Assert.Equal(changes, places is null ? null : string.Join(' ', places.OrderBy(place => place.Key).Select(place => $"{place.Key}:{place.Value}")));
    }

    /// <summary>A new role comes in at the bottom, with the highest id. Nothing else may change places, however often that happens.</summary>
    [Theory]
    [InlineData("1:3 3:2 2:1 9:1", 9, 1, 4, "1 9 3 2", "9:3")]
    [InlineData("1:3 3:2 2:1 9:1", 9, 3, 4, "1 3 9 2", "9:2")]
    [InlineData("1:3 3:2 2:1 9:1", 9, 7, 5, "9 1 3 2", "1:2 9:3")]
    [InlineData("1:3 3:2 2:1 9:1", 9, 2, 4, "1 3 2 9", "")]
    [InlineData("5:3 1:2 4:1", 1, 5, 4, "5 1 4", "")]
    [InlineData("5:3 1:2 4:1", 5, 1, 4, "5 1 4", "")]
    public void OnlyTheRoleItselfMovesBelowAnother(string now, ulong role, ulong upper, int limit, string order, string changes)
    {
        var roles = now.Split(' ').Select(item => item.Split(':')).ToDictionary(item => ulong.Parse(item[0], Plain), item => int.Parse(item[1], Plain));
        var next = RoleOrder.Below([.. roles.OrderByDescending(item => item.Value).ThenBy(item => item.Key).Select(item => item.Key)], role, upper);
        Assert.Equal(order, string.Join(' ', next));
        Assert.Equal(changes, string.Join(' ', RoleOrder.Places(roles, next, limit)!.OrderBy(place => place.Key).Select(place => $"{place.Key}:{place.Value}")));
    }

    [Fact]
    public async Task AnAdministratorPutsRolesInAnotherOrder()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        var page = await admin.GetFromJsonAsync<RolesPage>(Base, ApiJson.Options);
        Assert.Equal([(AboveBot, RoleLock.AboveBot), (BotRole, RoleLock.BotRole), (Head, RoleLock.AboveYou), (Moderator, null), (Captain, null), (SameName, null), (Everyone, null)],
            page!.Roles.Select(role => (role.Id, role.Lock)));
        var rights = fixture.Roles.Roles.Values.ToDictionary(role => role.Id, role => role with { Position = 0 });
        ulong[] before = fixture.Roles.Order(), swapped = [AboveBot, BotRole, Head, Moderator, SameName, Captain];

        // Member has Captain, and the moderator's height is Moderator, so labels change places freely below it.
        Assert.True((await CheckAsync(admin, before, swapped))!.Allowed);
        Assert.Equal(before, fixture.Roles.Order());
        Assert.Equal(HttpStatusCode.NoContent, (await SendAsync(admin, before, swapped)).StatusCode);
        Assert.Equal(swapped, fixture.Roles.Order());
        // Nothing but places is different.
        Assert.Equal(rights.Values, fixture.Roles.Roles.Values.Select(role => role with { Position = 0 }));

        // The first list is old now, also when only Discord noticed.
        await RefusedAsync(SendAsync(admin, before, before), "Roles.Stale");
        fixture.Roles.Meanwhile = () => fixture.Roles.Roles.Remove(SameName);
        await RefusedAsync(SendAsync(admin, swapped, before), "Roles.Stale");
        Assert.Equal([AboveBot, BotRole, Head, Moderator, Captain], fixture.Roles.Order());
    }

    [Fact]
    public async Task AnOrderThatChangesSomebodysPowerOrMovesALockedRoleIsRefused()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        ulong[] now = fixture.Roles.Order();
        ulong[] captainFirst = [AboveBot, BotRole, Head, Captain, Moderator, SameName];
        Assert.Equal([new RoleClash(Moderator, Captain)], (await CheckAsync(admin, now, captainFirst))!.Clashes);
        // The answer names the roles in the way.
        string text = await RefusedAsync(SendAsync(admin, now, captainFirst), "Roles.OrderRights");
        Assert.Contains("Moderator", text);
        Assert.Contains("Captain", text);
        await RefusedAsync(SendAsync(admin, now, [BotRole, AboveBot, Head, Moderator, Captain, SameName]), "Roles.AboveBot");
        await RefusedAsync(SendAsync(admin, now, [AboveBot, Head, BotRole, Moderator, Captain, SameName]), "Roles.BotRole");
        await RefusedAsync(SendAsync(admin, now, [AboveBot, BotRole, Moderator, Head, Captain, SameName]), "Roles.AboveYou");
        await RefusedAsync(SendAsync(admin, now, [AboveBot, BotRole, Head, Moderator, Captain, Captain]), "Roles.Invalid");
        await RefusedAsync(SendAsync(admin, now, now[..^1]), "Roles.Invalid");
        fixture.Roles.Complete = false;
        text = await RefusedAsync(SendAsync(admin, now, captainFirst), "Roles.OrderUnsure");
        Assert.Contains("Moderator", text);
        fixture.Roles.Roles[BotRole] = fixture.Roles.Roles[BotRole] with { Rights = 0 };
        await RefusedAsync(SendAsync(admin, now, captainFirst), "Roles.NoRight");
        Assert.Equal(now, fixture.Roles.Order());
        // The owner's own roles hold them back in nothing.
        (fixture.Roles.OwnerId, fixture.Roles.Complete) = (Admin, true);
        fixture.Roles.Roles[BotRole] = fixture.Roles.Roles[BotRole] with { Rights = ManageRoles };
        ulong[] below = [AboveBot, BotRole, Moderator, Head, Captain, SameName];
        Assert.Equal(HttpStatusCode.NoContent, (await SendAsync(admin, now, below)).StatusCode);
        Assert.Equal(below, fixture.Roles.Order());
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(await fixture.SignInAsync(Member), now, now)).StatusCode);
    }

    private static async Task<string> RefusedAsync(Task<HttpResponseMessage> answer, string code)
    {
        var response = await answer;
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal((HttpStatusCode.UnprocessableEntity, code), (response.StatusCode, problem.GetProperty("code").GetString()));
        return problem.ToString();
    }

    private static Task<HttpResponseMessage> SendAsync(HttpClient client, ulong[] before, ulong[] order) => client.PutAsJsonAsync(Base + "/order", new RoleOrderInput(before, order), ApiJson.Options);

    private static async Task<RoleOrderCheck?> CheckAsync(HttpClient client, ulong[] before, ulong[] order) =>
        await (await client.PostAsJsonAsync(Base + "/order/preview", new RoleOrderInput(before, order), ApiJson.Options)).Content.ReadFromJsonAsync<RoleOrderCheck>(ApiJson.Options);
}
