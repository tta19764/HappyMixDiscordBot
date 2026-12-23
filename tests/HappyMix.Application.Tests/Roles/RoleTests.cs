using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Roles;
using HappyMix.Application.Home;
using HappyMix.Application.Roles;
using HappyMix.Application.Tests.Api;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;
using static HappyMix.Application.Tests.Roles.FakeServerRoles;

namespace HappyMix.Application.Tests.Roles;

public sealed class RoleTests
{
    private const ulong Everyone = Server;
    private static readonly DateTimeOffset Now = new(2026, 12, 23, 12, 0, 0, TimeSpan.Zero);

    /// <summary>A server owned by 1 where HappyMix is 900 and everybody else has the given roles.</summary>
    private static RoleBook Book(IEnumerable<GuildRole> roles, Dictionary<ulong, ulong[]> has, ulong everyone = View, (ulong Role, RoleUse Use)[]? uses = null, RoleNotes? notes = null,
        bool complete = true, (ulong, ulong)[]? rented = null) => new(new RoleCensus(Everyone, 1, BotUser,
            [.. roles.Append(Role(BotRole, "HappyMix", 50, Administrator) with { Origin = RoleOrigin.App }).OrderByDescending(role => role.Position), Role(Everyone, "@everyone", -1, everyone)],
            [.. has.Select(pair => new RoleHolder(pair.Key, "User " + pair.Key, false, pair.Value)), new RoleHolder(BotUser, "HappyMix", true, [BotRole])], complete),
        notes ?? new RoleNotes(new Dictionary<ulong, bool>(), new Dictionary<ulong, ulong>(), new HashSet<string>(), []), (uses ?? []).ToLookup(item => item.Role, item => item.Use), rented);

    [Theory]
    [InlineData("Coach", RoleKind.Display, true)]
    [InlineData("───────", RoleKind.Separator, false)]
    [InlineData("── Games ──", RoleKind.Separator, false)]
    [InlineData("CS2 alerts", RoleKind.Alerts, false)]
    [InlineData("Сповіщення про стріми", RoleKind.Alerts, false)]
    [InlineData("Новости", RoleKind.Alerts, false)]
    [InlineData("Newsletter-free zone", RoleKind.Display, true)]
    [InlineData("🎮", RoleKind.Display, true)]
    public void ARoleIsUnderstoodByItsName(string name, RoleKind kind, bool shown)
    {
        var role = Role(10, name, 5, View);
        var book = Book([role], new() { [1] = [], [2] = [10] });
        Assert.Equal((kind, shown), (book.Kind(role), book.Shown(role)));
    }

    [Fact]
    public void ProfilesLeaveOutRolesThatSayNothingAboutAPerson()
    {
        GuildRole[] roles =
        [
            Role(10, "Moderator", 20, Kick), Role(11, "Night stack", 19, 0), Role(12, "Dota 2", 18, 0), Role(13, "Everybody", 17, 0), Role(14, "Secret room", 16, 0) with { Channels = 2 },
            Role(15, "Gold", 15, 0) with { Color = "#ffcc00" }, Role(16, "gold!", 14, 0), Role(17, "Booster", 13, 0) with { Origin = RoleOrigin.Booster }, Role(18, "Hidden by hand", 12, 0),
            Role(19, "Alerts", 11, 0)
        ];
        var has = Enumerable.Range(1, 6).ToDictionary(id => (ulong)id, _ => new ulong[] { 13 });
        has[2] = [.. roles.Select(role => role.Id)];
        var book = Book(roles, has, uses: [(11, new RoleUse(RoleUseKind.Group, "Night stack")), (12, new RoleUse(RoleUseKind.News, "Dota 2"))],
            notes: new RoleNotes(new Dictionary<ulong, bool> { [18] = false, [19] = true }, new Dictionary<ulong, ulong>(), new HashSet<string>(), []));
        Assert.Equal(["Moderator", "Gold", "Booster", "Alerts"], book.Badges(2).Select(badge => badge.Name));
        Assert.Equal((RoleKind.Group, RoleKind.News, RoleKind.Common, RoleKind.Access), (book.Kind(roles[1]), book.Kind(roles[2]), book.Kind(roles[3]), book.Kind(roles[4])));
        Assert.Empty(book.Badges(1));
    }

    [Fact]
    public void AdviceFindsRisksRepeatsAndUnusedRoles()
    {
        GuildRole[] roles =
        [
            Role(10, "Admin", 40, Administrator), Role(11, "Moderator", 30, Kick), Role(12, "Helper", 29, Kick), Role(13, "Gold", 20, 0) with { Color = "#ffcc00" }, Role(14, "GOLD", 19, 0),
            Role(15, "Old cup", 18, 0), Role(16, "New cup", 17, 0) with { CreatedAt = Now }, Role(17, "Empty group", 16, 0), Role(18, "Plain", 15, 0), Role(19, "Too high", 60, 0) with { Hoisted = true },
            Role(20, "─────", 14, 0)
        ];
        var has = Enumerable.Range(1, 8).ToDictionary(id => (ulong)id, _ => new ulong[] { 10 });
        has[7] = [11, 13];
        has[8] = [12, 14, 18, 19];
        var book = Book(roles, has, View | Messages, [(17, new RoleUse(RoleUseKind.Group, "Empty group"))]);
        var advice = RoleAdvisor.Advise(book, Now);
        Assert.Equal([
            (RoleAdviceKind.RiskyEveryone, "100"), (RoleAdviceKind.RiskyRole, "10"), (RoleAdviceKind.ManyAdministrators, "10"), (RoleAdviceKind.Repeats, "13,14"),
            (RoleAdviceKind.Repeats, "11,12"), (RoleAdviceKind.Unused, "15"), (RoleAdviceKind.Empty, "18"), (RoleAdviceKind.OutOfReach, "19")
        ], advice.Select(item => (item.Kind, string.Join(',', item.Roles))));
        Assert.Equal([RepeatReason.Name, RepeatReason.Rights], advice.Where(item => item.Kind == RoleAdviceKind.Repeats).Select(item => item.Reason!.Value));
        // Without the whole member list nothing is called unused.
        Assert.DoesNotContain(RoleAdvisor.Advise(Book(roles, has, complete: false), Now), item => item.Kind is RoleAdviceKind.Unused or RoleAdviceKind.Repeats);
    }

    [Fact]
    public void ExactRightsComeFromKeptRolesAndOneOfTheMembersOwn()
    {
        GuildRole[] roles = [Role(10, "Moderator", 30, Kick | Ban), Role(11, "Kicker", 20, Kick), Role(12, "High", 60, Messages), Role(13, "Coach", 10, 0), Role(14, "Rented", 9, Ban)];
        var book = Book(roles, new() { [1] = [], [2] = [10, 11, 13], [3] = [12], [4] = [14] }, rented: [(4, 14)]);
        // Moderator goes because of Ban, Kick stays through Kicker, and Manage Messages comes from a role of their own.
        var plan = RightsPlanner.Plan(book, book.Member(2)!, View | Kick | Messages, 1);
        Assert.Equal([10UL], plan.Remove);
        Assert.Equal((Messages, 0UL, 0UL), (plan.Own, plan.Stuck, plan.Lacking));
        // What everybody has, what a role above HappyMix gives and what is paid for can't be taken.
        Assert.Equal(View | Messages, RightsPlanner.Plan(book, book.Member(3)!, 0, 1).Stuck);
        Assert.Equal((0, View | Ban), (RightsPlanner.Plan(book, book.Member(4)!, 0, 1).Remove.Count, RightsPlanner.Plan(book, book.Member(4)!, 0, 1).Stuck));
        // Administrator alone stands for everything.
        Assert.Equal(Administrator, RightsPlanner.Plan(book, book.Member(2)!, Administrator, 1).Own);
    }

    [Fact]
    public void PresetsAndTheCatalogHaveTextsInEveryLanguage()
    {
        var folder = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(folder.FullName, "global.json")))
            folder = folder.Parent!;
        foreach (string language in new[] { "en", "uk", "ru" })
        {
            var texts = JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(Path.Combine(folder.FullName, "src", "HappyMix.Web", "src", "texts", $"{language}.json")))!;
            Assert.All(ServerRights.All.Select(right => "Right_" + right.Key).Concat(RolePresets.All.Select(preset => "Preset_" + preset.Key))
                .Concat(Enum.GetNames<RoleKind>().Select(kind => "Role_Kind_" + JsonNamingPolicy.CamelCase.ConvertName(kind)))
                .Concat(Enum.GetNames<RoleAdviceKind>().Select(kind => "Advice_" + JsonNamingPolicy.CamelCase.ConvertName(kind))), key => Assert.Contains(key, texts.Keys));
        }
    }

    [Fact]
    public async Task AnAdministratorMakesChangesAndDeletesRoles()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        var made = await admin.PostAsJsonAsync(Base + "roles", new RoleInput(" Coach ", "#2ecc71", true, false, [], RoleShown.Auto), ApiJson.Options);
        ulong id = (await made.Content.ReadFromJsonAsync<SavedRole>(ApiJson.Options))!.Id;
        Assert.Equal(("Coach", "#2ecc71", 0UL), (fixture.Roles.Roles[id].Name, fixture.Roles.Roles[id].Color, fixture.Roles.Roles[id].Rights));
        await OkAsync(admin.PutAsJsonAsync(Base + $"roles/{id}/people", new RoleChangesInput([Member, Organizer], []), ApiJson.Options));
        Assert.Contains(id, fixture.Roles.Has[Member]);
        Assert.Equal(["Captain", "Coach"], (await CardAsync(admin, Member)).Roles.Select(role => role.Name));

        // Permissions the panel doesn't know stay.
        fixture.Roles.Roles[id] = fixture.Roles.Roles[id] with { Rights = 1UL << 41 };
        await OkAsync(admin.PutAsJsonAsync(Base + $"roles/{id}", new RoleInput("Coach", null, false, false, ["kickMembers"], RoleShown.Never), ApiJson.Options));
        Assert.Equal((1UL << 41) | Kick, fixture.Roles.Roles[id].Rights);
        Assert.Equal(["Captain"], (await CardAsync(admin, Member)).Roles.Select(role => role.Name));
        await OkAsync(admin.DeleteAsync(Base + $"roles/{id}"));
        Assert.DoesNotContain(id, fixture.Roles.Roles.Keys);
        await RefusedAsync(admin.PostAsJsonAsync(Base + "roles", new RoleInput("x", "red", false, false, [], RoleShown.Auto), ApiJson.Options), "Roles.Invalid");
        await RefusedAsync(admin.PostAsJsonAsync(Base + "roles", new RoleInput("x", null, false, false, ["everything"], RoleShown.Auto), ApiJson.Options), "Roles.Invalid");
    }

    [Fact]
    public async Task NobodyGetsAroundDiscordsOrderOfRoles()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        // One's own highest role, one above HappyMix and an app's.
        foreach (var (role, code) in new[] { (Head, "Roles.AboveYou"), (AboveBot, "Roles.AboveBot"), (BotRole, "Roles.App") })
        {
            await RefusedAsync(admin.PutAsJsonAsync(Base + $"roles/{role}", new RoleInput("x", null, false, false, [], RoleShown.Auto), ApiJson.Options), code);
            await RefusedAsync(admin.DeleteAsync(Base + $"roles/{role}"), code);
            await RefusedAsync(admin.PutAsJsonAsync(Base + $"roles/people/{Member}", new RoleChangesInput([role], []), ApiJson.Options), code);
            await RefusedAsync(admin.PostAsJsonAsync(Base + $"roles/{Captain}/merge", new MergeInput(role), ApiJson.Options), code);
        }
        // Showing it on profiles is up to HappyMix alone.
        await OkAsync(admin.PutAsJsonAsync(Base + $"roles/{AboveBot}", new RoleInput("Above the bot", null, false, false, [], RoleShown.Never), ApiJson.Options));
        Assert.Equal((false, RoleShown.Never), (await PageAsync(admin)).Roles.Where(role => role.Id == AboveBot).Select(role => (role.Shown, role.Choice)).Single());
        await RefusedAsync(admin.DeleteAsync(Base + $"roles/{Everyone}"), "Roles.Invalid");
        await RefusedAsync(admin.PutAsJsonAsync(Base + $"roles/people/{Owner}/rights", new RightsInput([]), ApiJson.Options), "Roles.Owner");
        // HappyMix gives only what it has.
        fixture.Roles.Roles[BotRole] = fixture.Roles.Roles[BotRole] with { Rights = ManageRoles };
        await RefusedAsync(admin.PutAsJsonAsync(Base + $"roles/{Captain}", new RoleInput("Captain", null, false, false, ["banMembers"], RoleShown.Auto), ApiJson.Options), "Roles.Lacking");
        await RefusedAsync(admin.PutAsJsonAsync(Base + $"roles/people/{Member}/rights", new RightsInput(["banMembers"]), ApiJson.Options), "Roles.Lacking");
        fixture.Roles.Roles[BotRole] = fixture.Roles.Roles[BotRole] with { Rights = 0 };
        await RefusedAsync(admin.PostAsJsonAsync(Base + "roles", new RoleInput("x", null, false, false, [], RoleShown.Auto), ApiJson.Options), "Roles.NoRight");
    }

    [Fact]
    public async Task RolesThatHappyMixNeedsStay()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        var groups = fixture.Services.GetRequiredService<IGuildGroupStore>();
        await groups.UpdateAsync(Server, "Captains", _ => new GuildGroup("Captains", Organizer, [Organizer], [], RoleId: Captain));
        await RefusedAsync(admin.DeleteAsync(Base + $"roles/{Captain}"), "Roles.InUse");
        await RefusedAsync(admin.PutAsJsonAsync(Base + $"roles/people/{Member}", new RoleChangesInput([], [Captain]), ApiJson.Options), "Roles.NotGiven");
        Assert.Empty((await CardAsync(admin, Member)).Roles);

        var coins = fixture.Services.GetRequiredService<ICoinStore>();
        await coins.StartRentalAsync(new RoleRental(0, Server, Organizer, SameName, 5, Now, DateTimeOffset.UtcNow.AddHours(1)));
        await RefusedAsync(admin.PutAsJsonAsync(Base + $"roles/people/{Organizer}", new RoleChangesInput([], [SameName]), ApiJson.Options), "Roles.Rented");
    }

    [Fact]
    public async Task MergingMovesEverybodyBeforeTheRoleGoes()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        fixture.Roles.Refuses.Add(Organizer);
        await RefusedAsync(admin.PostAsJsonAsync(Base + $"roles/{SameName}/merge", new MergeInput(Captain), ApiJson.Options), "Roles.Partly");
        Assert.Contains(SameName, fixture.Roles.Has[Organizer]);
        fixture.Roles.Refuses.Clear();
        fixture.Roles.Roles[SameName] = fixture.Roles.Roles[SameName] with { Channels = 1 };
        await RefusedAsync(admin.PostAsJsonAsync(Base + $"roles/{SameName}/merge", new MergeInput(Captain), ApiJson.Options), "Roles.HasChannels");
        fixture.Roles.Roles[SameName] = fixture.Roles.Roles[SameName] with { Channels = 0 };
        await OkAsync(admin.PostAsJsonAsync(Base + $"roles/{SameName}/merge", new MergeInput(Captain), ApiJson.Options));
        Assert.Equal([Captain, Moderator], fixture.Roles.Has[Organizer].Order());
        Assert.DoesNotContain(SameName, fixture.Roles.Roles.Keys);
    }

    [Fact]
    public async Task AMemberGetsExactlyTheChosenRightsAndLosesTheirOwnRoleWithThem()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        string rights = Base + $"roles/people/{Organizer}/rights";
        var preview = await (await admin.PostAsJsonAsync(rights + "/preview", new RightsInput(["viewChannels", "kickMembers"]), ApiJson.Options)).Content.ReadFromJsonAsync<RightsPreview>(ApiJson.Options);
        Assert.Equal([Moderator], preview!.Remove);
        Assert.Equal(["kickMembers"], preview.Own);
        Assert.Contains(Moderator, fixture.Roles.Has[Organizer]);

        await OkAsync(admin.PutAsJsonAsync(rights, new RightsInput(["viewChannels", "kickMembers"]), ApiJson.Options));
        ulong own = Assert.Single(fixture.Roles.Has[Organizer], id => id >= 1000);
        Assert.Equal(Kick, fixture.Roles.Roles[own].Rights);
        Assert.DoesNotContain(Moderator, fixture.Roles.Has[Organizer]);
        Assert.DoesNotContain((await CardAsync(admin, Organizer)).Roles, role => role.Id == own);
        // Nobody else can get it.
        await RefusedAsync(admin.PutAsJsonAsync(Base + $"roles/people/{Member}", new RoleChangesInput([own], []), ApiJson.Options), "Roles.NotGiven");

        await OkAsync(admin.PutAsJsonAsync(rights, new RightsInput(["viewChannels", "banMembers"]), ApiJson.Options));
        Assert.Equal(Ban, fixture.Roles.Roles[own].Rights);
        await OkAsync(admin.PutAsJsonAsync(rights, new RightsInput(["viewChannels"]), ApiJson.Options));
        Assert.DoesNotContain(own, fixture.Roles.Roles.Keys);

        // A refused change leaves no role behind.
        fixture.Roles.Refuses.Add(Organizer);
        int before = fixture.Roles.Roles.Count;
        await RefusedAsync(admin.PutAsJsonAsync(rights, new RightsInput(["kickMembers"]), ApiJson.Options), "Roles.Refused");
        Assert.Equal(before, fixture.Roles.Roles.Count);
    }

    [Fact]
    public async Task AdviceIsDismissedPresetsAreSavedAndMembersHideTheirRoles()
    {
        await using var fixture = await CreateAsync();
        var (admin, member) = (await fixture.SignInAsync(Admin), await fixture.SignInAsync(Member));
        var repeats = (await PageAsync(admin)).Advice.Single(item => item.Kind == RoleAdviceKind.Repeats);
        Assert.Equal([Captain, SameName], repeats.Roles);
        await OkAsync(admin.PutAsJsonAsync(Base + "roles/advice", new AdviceInput(repeats.Key, true), ApiJson.Options));
        Assert.True((await PageAsync(admin)).Advice.Single(item => item.Key == repeats.Key).Dismissed);

        await OkAsync(admin.PostAsJsonAsync(Base + "roles/presets", new PresetInput("Door", ["kickMembers"]), ApiJson.Options));
        await OkAsync(admin.PostAsJsonAsync(Base + "roles/presets", new PresetInput("door", ["banMembers"]), ApiJson.Options));
        var preset = (await PageAsync(admin)).Presets.Single(item => item.Id is not null);
        Assert.Equal(["banMembers"], preset.Rights);
        await OkAsync(admin.DeleteAsync(Base + $"roles/presets/{preset.Id}"));
        Assert.DoesNotContain((await PageAsync(admin)).Presets, item => item.Id is not null);

        async Task<string[]> ListedAsync() => (await admin.GetFromJsonAsync<ServerMembers>(Base + "members", ApiJson.Options))!.Members.Single(item => item.UserId == Member).Roles
            .Select(role => role.Name).ToArray();
        Assert.Equal(["Captain"], await ListedAsync());
        await OkAsync(member.PutAsJsonAsync(Base + "card", new MemberCardInput(["roles"], null, null), ApiJson.Options));
        Assert.Empty(await ListedAsync());
        Assert.Empty((await CardAsync(admin, Member)).Roles);
        Assert.Single((await CardAsync(member, Member)).Roles);
    }

    private static async Task<MemberCard> CardAsync(HttpClient client, ulong user) => (await client.GetFromJsonAsync<MemberCard>(Base + $"members/{user}/card", ApiJson.Options))!;

    private static async Task<RolesPage> PageAsync(HttpClient client) => (await client.GetFromJsonAsync<RolesPage>(Base + "roles", ApiJson.Options))!;

    private static async Task OkAsync(Task<HttpResponseMessage> answer)
    {
        var response = await answer;
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
    }

    private static async Task RefusedAsync(Task<HttpResponseMessage> answer, string code)
    {
        var response = await answer;
        Assert.Equal((HttpStatusCode.UnprocessableEntity, code), (response.StatusCode, (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()));
    }
}
