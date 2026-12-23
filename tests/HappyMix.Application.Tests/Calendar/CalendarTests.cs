using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Calendar;
using HappyMix.Application.Tests.Api;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Calendar;

public sealed class CalendarTests
{
    [Theory]
    [InlineData("Easter", 2027, "2027-05-02")]
    [InlineData("Easter", 2028, "2028-04-16")]
    [InlineData("Trinity", 2027, "2027-06-20")]
    [InlineData("Mothers", 2026, "2026-05-10")]
    [InlineData("Vyshyvanka", 2026, "2026-05-21")]
    [InlineData("Fathers", 2027, "2027-06-20")]
    [InlineData("Holodomor", 2027, "2027-11-27")]
    [InlineData("Programmers", 2027, "2027-09-13")]
    [InlineData("Programmers", 2028, "2028-09-12")]
    public void MovingCelebrationsFallOnTheRightDay(string key, int year, string date) =>
        Assert.Equal(DateOnly.Parse(date, System.Globalization.CultureInfo.InvariantCulture), CelebrationCatalog.All.Single(item => item.Key == key).On(year));

    [Fact]
    public void EveryCelebrationHasANameAndAnExplanationInEveryLanguage()
    {
        Assert.Equal(CelebrationCatalog.All.Count, CelebrationCatalog.All.Select(item => item.Key).Distinct().Count());
        var folder = new DirectoryInfo(AppContext.BaseDirectory);
        while (folder is not null && !File.Exists(Path.Combine(folder.FullName, "HappyMixBotRootSolution.sln")))
            folder = folder.Parent;
        Assert.NotNull(folder);
        foreach (string language in new[] { "en", "uk", "ru" })
        {
            var texts = JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(Path.Combine(folder.FullName, "src", "HappyMix.Web", "src", "texts", $"{language}.json")))!;
            Assert.All(CelebrationCatalog.All.SelectMany(item => new[] { $"Day_{item.Key}", $"DayAbout_{item.Key}" }), key => Assert.Contains(key, texts.Keys));
        }
    }

    [Fact]
    public async Task MembersAddCelebrationsAndOnlyTheirAuthorOrAnAdministratorChangesThem()
    {
        await using var fixture = await CreateAsync();
        var (author, other, admin) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer), await fixture.SignInAsync(Admin));
        await RefusedAsync(author.PostAsJsonAsync(Base + "calendar/celebrations", new CelebrationInput("Never", null, 2, 30, null), ApiJson.Options));
        await RefusedAsync(author.PostAsJsonAsync(Base + "calendar/celebrations", new CelebrationInput("Not a leap year", null, 2, 29, 2027), ApiJson.Options));
        await OkAsync(author.PostAsJsonAsync(Base + "calendar/celebrations", new CelebrationInput(" Server day ", " ", 2, 29, null), ApiJson.Options));
        await OkAsync(author.PostAsJsonAsync(Base + "calendar/celebrations", new CelebrationInput("LAN party", "At Max’s", 2, 10, 2027), ApiJson.Options));

        var february = (await GetAsync<CalendarView>(author, "calendar?from=2027-02-01&to=2027-02-28")).Celebrations.Where(item => item.Kind == CelebrationKind.Own).ToArray();
        Assert.Equal([("LAN party", new DateOnly(2027, 2, 10)), ("Server day", new DateOnly(2027, 2, 28))], february.Select(item => (item.Name!, item.Date)));
        Assert.Null(february[1].About);
        Assert.Equal("Server day", Assert.Single((await GetAsync<CalendarView>(author, "calendar?from=2028-02-01&to=2028-02-29")).Celebrations, item => item.Kind == CelebrationKind.Own).Name);

        string id = february[0].Id;
        Assert.True(february[0].CanChange);
        Assert.False((await GetAsync<CelebrationCard[]>(other, "calendar/celebrations")).Single(item => item.Id == id).CanChange);
        await RefusedAsync(other.PutAsJsonAsync(Base + $"calendar/celebrations/{id}", new CelebrationInput("Mine", null, 1, 1, null), ApiJson.Options));
        await RefusedAsync(other.DeleteAsync(Base + $"calendar/celebrations/{id}"));
        await OkAsync(admin.PutAsJsonAsync(Base + $"calendar/celebrations/{id}", new CelebrationInput("LAN party 2", null, 2, 11, 2027), ApiJson.Options));
        var changed = (await GetAsync<CelebrationCard[]>(author, "calendar/celebrations")).Single(item => item.Id == id);
        Assert.Equal(("LAN party 2", Member, 11), (changed.Name, changed.AddedBy, changed.Day));
        await OkAsync(author.DeleteAsync(Base + $"calendar/celebrations/{id}"));
        await RefusedAsync(author.DeleteAsync(Base + $"calendar/celebrations/{id}"));
    }

    [Fact]
    public async Task ACelebrationTurnedOffLeavesTheCalendarButStaysOnTheList()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        const string may = "calendar?from=2027-05-01&to=2027-05-31";
        Assert.Contains((await GetAsync<CalendarView>(admin, may)).Celebrations, item => item.Id == "Easter" && item.Date == new DateOnly(2027, 5, 2));
        await OkAsync(admin.PutAsJsonAsync(Base + "calendar/celebrations/Easter/shown", new CelebrationShown(false), ApiJson.Options));
        Assert.DoesNotContain((await GetAsync<CalendarView>(admin, may)).Celebrations, item => item.Id == "Easter");
        Assert.False((await GetAsync<CelebrationCard[]>(admin, "calendar/celebrations")).Single(item => item.Id == "Easter").Shown);
        await OkAsync(admin.PutAsJsonAsync(Base + "calendar/celebrations/Easter/shown", new CelebrationShown(true), ApiJson.Options));
        Assert.Contains((await GetAsync<CalendarView>(admin, may)).Celebrations, item => item.Id == "Easter");
        await RefusedAsync(admin.PutAsJsonAsync(Base + "calendar/celebrations/Nothing/shown", new CelebrationShown(false), ApiJson.Options));
    }

    [Fact]
    public async Task VacationsAreSeenByEveryoneAndChangedByTheirOwner()
    {
        await using var fixture = await CreateAsync();
        var (owner, other, admin) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer), await fixture.SignInAsync(Admin));
        var today = (await GetAsync<VacationList>(owner, "calendar/vacations")).Today;
        await RefusedAsync(owner.PostAsJsonAsync(Base + "calendar/vacations", new VacationInput(today, today.AddDays(-1), null), ApiJson.Options));
        await RefusedAsync(owner.PostAsJsonAsync(Base + "calendar/vacations", new VacationInput(today, today.AddDays(366), null), ApiJson.Options));
        await OkAsync(owner.PostAsJsonAsync(Base + "calendar/vacations", new VacationInput(today.AddDays(10), today.AddDays(20), "Carpathians"), ApiJson.Options));

        var seen = Assert.Single((await GetAsync<VacationList>(other, "calendar/vacations")).Vacations);
        Assert.Equal((Member, today.AddDays(10), today.AddDays(20), "Carpathians"), (seen.UserId, seen.From, seen.To, seen.Note));
        // One day of it is enough to be in the range.
        Assert.Single((await GetAsync<CalendarView>(other, $"calendar?from={today.AddDays(20):yyyy-MM-dd}&to={today.AddDays(30):yyyy-MM-dd}")).Vacations);
        Assert.Empty((await GetAsync<CalendarView>(other, $"calendar?from={today.AddDays(21):yyyy-MM-dd}&to={today.AddDays(30):yyyy-MM-dd}")).Vacations);

        await RefusedAsync(other.DeleteAsync(Base + $"calendar/vacations/{seen.Id}"));
        await RefusedAsync(admin.PutAsJsonAsync(Base + $"calendar/vacations/{seen.Id}", new VacationInput(today, today, null), ApiJson.Options));
        await OkAsync(owner.PutAsJsonAsync(Base + $"calendar/vacations/{seen.Id}", new VacationInput(today, today, null), ApiJson.Options));
        Assert.Equal(today, Assert.Single((await GetAsync<VacationList>(owner, "calendar/vacations")).Vacations).To);
        await OkAsync(admin.DeleteAsync(Base + $"calendar/vacations/{seen.Id}"));
        Assert.Empty((await GetAsync<VacationList>(owner, "calendar/vacations")).Vacations);
    }

    [Fact]
    public async Task BirthdaysAreInTheCalendarWithoutAYear()
    {
        await using var fixture = await CreateAsync();
        var owner = await fixture.SignInAsync(Member);
        await owner.PutAsJsonAsync(Base + "me/birthday", new BirthdayInput(2, 29, 1992), ApiJson.Options);
        // 29 February is on 28 February in other years.
        Assert.Equal(new CalendarBirthday(Member, new DateOnly(2027, 2, 28)),
            Assert.Single((await GetAsync<CalendarView>(await fixture.SignInAsync(Organizer), "calendar?from=2027-01-25&to=2027-03-07")).Birthdays));
        await RefusedAsync(owner.GetAsync(Base + "calendar?from=2027-01-01&to=2027-12-31"));
    }

    private static async Task<T> GetAsync<T>(HttpClient client, string path) => (await client.GetFromJsonAsync<T>(Base + path, ApiJson.Options))!;

    private static async Task OkAsync(Task<HttpResponseMessage> answer) => Assert.Equal(HttpStatusCode.NoContent, (await answer).StatusCode);

    private static async Task RefusedAsync(Task<HttpResponseMessage> answer) => Assert.Equal(HttpStatusCode.UnprocessableEntity, (await answer).StatusCode);
}
