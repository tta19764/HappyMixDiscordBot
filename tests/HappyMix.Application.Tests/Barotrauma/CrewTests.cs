using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HappyMix.Application.Abstractions.Barotrauma;
using HappyMix.Application.Barotrauma;
using HappyMix.Application.Roles;
using HappyMix.Application.Tests.Api;
using HappyMix.Bot.Interactions;
using static HappyMix.Application.Tests.Api.ApiFixture;
using static HappyMix.Application.Tests.Roles.FakeServerRoles;

namespace HappyMix.Application.Tests.Barotrauma;

public sealed class CrewTests
{
    private static readonly string Address = $"/api/v1/servers/{Server}/barotrauma/crew";

    [Fact]
    public async Task MembersPickJobsAndSeeWhoPlaysWhat()
    {
        await using var fixture = await CreateAsync();
        var member = await fixture.SignInAsync(Member);
        Assert.Equal("\"noRole\"", await (await PickAsync(member, "engineer", "captain")).Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, (await PickAsync(await fixture.SignInAsync(Admin), "captain")).StatusCode);

        var crew = await member.GetFromJsonAsync<JsonElement>(Address);
        Assert.Equal(["engineer", "captain"], crew.GetProperty("mine").EnumerateArray().Select(job => job.GetString()));
        Assert.Equal(6, crew.GetProperty("jobs").GetArrayLength());
        Assert.Equal(2, crew.GetProperty("people").GetArrayLength());

        // The same job twice, too many of them, and none at all.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await PickAsync(member, "engineer", "engineer")).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await PickAsync(member, "engineer", "captain", "mechanic", "assistant")).StatusCode);
        await PickAsync(member);
        Assert.Equal(1, (await member.GetFromJsonAsync<JsonElement>(Address)).GetProperty("people").GetArrayLength());

        // Someone who left the server isn't in its crew.
        fixture.Roles.Has.Remove(Admin);
        Assert.Equal(0, (await member.GetFromJsonAsync<JsonElement>(Address)).GetProperty("people").GetArrayLength());
    }

    [Fact]
    public async Task NothingIsMadeInDiscordUntilAnAdministratorSaysSo()
    {
        await using var fixture = await CreateAsync();
        var (admin, member) = (await fixture.SignInAsync(Admin), await fixture.SignInAsync(Member));
        int before = fixture.Roles.Roles.Count;
        await PickAsync(member, "engineer", "captain");
        Assert.Equal(before, fixture.Roles.Roles.Count);
        Assert.Equal(HttpStatusCode.Forbidden, (await member.GetAsync(Address + "/roles")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SaveAsync(member, false, New("engineer", "Engineer"))).StatusCode);

        // Whoever picked the job already gets its role; the new role has no rights.
        Assert.Equal(HttpStatusCode.NoContent, (await SaveAsync(admin, false, New("engineer", "Reactor crew"), New("mechanic", "Mechanic"))).StatusCode);
        var made = fixture.Roles.Roles.Values.Single(role => role.Name == "Reactor crew");
        Assert.Equal((0UL, "#e0b86e", true), (made.Rights, made.Color, made.Mentionable));
        Assert.Contains(made.Id, fixture.Roles.Has[Member]);

        // Another first job, another role; the one an administrator gave for something else stays.
        Assert.Equal("\"given\"", await (await PickAsync(member, "mechanic", "engineer")).Content.ReadAsStringAsync());
        ulong mechanic = fixture.Roles.Roles.Values.Single(role => role.Name == "Mechanic").Id;
        Assert.Equal([Captain, mechanic], fixture.Roles.Has[Member].Order());
        Assert.Equal("\"noRole\"", await (await PickAsync(member, "assistant")).Content.ReadAsStringAsync());
        Assert.Equal([Captain], fixture.Roles.Has[Member]);

        // Turning it off deletes only what HappyMix made, and only when asked.
        await PickAsync(member, "mechanic");
        Assert.Equal(HttpStatusCode.NoContent, (await SaveAsync(admin, true, Off("mechanic"))).StatusCode);
        Assert.False(fixture.Roles.Roles.ContainsKey(mechanic));
        Assert.True(fixture.Roles.Roles.ContainsKey(made.Id));
        Assert.Equal(HttpStatusCode.NoContent, (await SaveAsync(admin, false, Off("engineer"))).StatusCode);
        Assert.True(fixture.Roles.Roles.ContainsKey(made.Id));
    }

    [Fact]
    public async Task ARoleWithPowerNeverStandsForAJob()
    {
        await using var fixture = await CreateAsync();
        var (admin, member) = (await fixture.SignInAsync(Admin), await fixture.SignInAsync(Member));
        var page = await admin.GetFromJsonAsync<JsonElement>(Address + "/roles");
        string[] choices = page.GetProperty("choices").EnumerateArray().Select(role => role.GetProperty("id").GetString()!).ToArray();
        Assert.Contains($"{Captain}", choices);
        Assert.All(new[] { Moderator, Head, AboveBot, BotRole, Server }, role => Assert.DoesNotContain($"{role}", choices));
        foreach (ulong role in new[] { Moderator, AboveBot, Server, 12345UL })
            Assert.Equal(HttpStatusCode.UnprocessableEntity, (await SaveAsync(admin, false, Use("captain", role))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await SaveAsync(admin, false, Use("captain", Captain), Use("engineer", Captain))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await SaveAsync(admin, false, New("captain", "  "))).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await SaveAsync(admin, false, Use("captain", SameName))).StatusCode);
        Assert.Equal("\"given\"", await (await PickAsync(member, "captain")).Content.ReadAsStringAsync());
        Assert.Contains(SameName, fixture.Roles.Has[Member]);
        await PickAsync(member);
        Assert.DoesNotContain(SameName, fixture.Roles.Has[Member]);

        // Somebody gave the role rights later: members can't get those by picking a job.
        fixture.Roles.Roles[SameName] = fixture.Roles.Roles[SameName] with { Rights = Ban };
        Assert.Equal("\"failed\"", await (await PickAsync(member, "captain")).Content.ReadAsStringAsync());
        Assert.DoesNotContain(SameName, fixture.Roles.Has[Member]);
        Assert.Equal("captain", (await member.GetFromJsonAsync<JsonElement>(Address)).GetProperty("mine")[0].GetString());
    }

    [Fact]
    public async Task TheRoleOfAJobIsNeitherGivenByHandNorSold()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        await SaveAsync(admin, false, Use("securityOfficer", Captain));
        var roles = await admin.GetFromJsonAsync<JsonElement>($"/api/v1/servers/{Server}/roles");
        var role = roles.GetProperty("roles").EnumerateArray().Single(role => role.GetProperty("id").GetString() == $"{Captain}");
        Assert.Equal(("job", false, "job-securityOfficer"), (role.GetProperty("kind").GetString(), role.GetProperty("canGive").GetBoolean(), role.GetProperty("look").GetString()));
        Assert.False(RoleBook.Sells(RoleKind.Job));
        // It can't be deleted while a job has it.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.DeleteAsync($"/api/v1/servers/{Server}/roles/{Captain}")).StatusCode);
    }

    [Fact]
    public async Task ARefusalOfDiscordKeepsTheJob()
    {
        await using var fixture = await CreateAsync();
        var (admin, member) = (await fixture.SignInAsync(Admin), await fixture.SignInAsync(Member));
        await SaveAsync(admin, false, Use("captain", SameName));
        fixture.Roles.Refuses.Add(Member);
        Assert.Equal("\"failed\"", await (await PickAsync(member, "captain")).Content.ReadAsStringAsync());
        Assert.Equal(1, (await member.GetFromJsonAsync<JsonElement>(Address)).GetProperty("people").GetArrayLength());
    }

    [Fact]
    public void TheMenuInDiscordChangesOnlyTheFirstJob()
    {
        CrewJob[] mine = [CrewJob.Captain, CrewJob.Engineer, CrewJob.Mechanic];
        Assert.Equal([CrewJob.Assistant, CrewJob.Engineer, CrewJob.Mechanic], BarotraumaModule.Picked(mine, "Assistant"));
        Assert.Equal([CrewJob.Engineer, CrewJob.Mechanic], BarotraumaModule.Picked(mine, "Engineer"));
        Assert.Empty(BarotraumaModule.Picked(mine, BarotraumaModule.NoJob));
        Assert.Empty(BarotraumaModule.Picked(mine, "99"));
    }

    [Theory]
    [InlineData("en"), InlineData("uk"), InlineData("ru")]
    public void TheCrewFitsAMessage(string language)
    {
        var people = Enumerable.Range(0, 60).Select(id => new CrewMember(900000000000000000UL + (ulong)id, [CrewJob.Captain, CrewJob.Engineer])).ToArray();
        var embed = BarotraumaModule.Embed(new CrewPage(CrewRules.Jobs.Select(job => new CrewJobRow(job, CrewRules.Color(job), null, null)).ToArray(), people, [], 3), language);
        Assert.Equal(6, embed.Fields.Length);
        Assert.All(embed.Fields, field => Assert.InRange(field.Value.Length, 1, 1024));
        Assert.Contains("+45", embed.Fields[0].Value, StringComparison.Ordinal);
    }

    private static Task<HttpResponseMessage> PickAsync(HttpClient client, params string[] jobs) => client.PutAsJsonAsync(Address + "/me", new { jobs });
    private static Task<HttpResponseMessage> SaveAsync(HttpClient client, bool deleteUnused, params object[] jobs) => client.PutAsJsonAsync(Address + "/roles", new { jobs, deleteUnused });
    private static object New(string job, string newName) => new { job, newName };
    private static object Use(string job, ulong roleId) => new { job, roleId = $"{roleId}" };
    private static object Off(string job) => new { job };
}
