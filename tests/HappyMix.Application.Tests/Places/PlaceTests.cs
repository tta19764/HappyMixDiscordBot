using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Places;
using HappyMix.Application.Places;
using HappyMix.Application.Tests.Api;
using HappyMix.Infrastructure.Places;
using Microsoft.Extensions.Logging.Abstractions;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Places;

public sealed class PlaceTests
{
    private static readonly DateOnly Day = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-3);
    private static readonly PlaceInput Cafe = new(" Coffee ", PlaceKind.Cafe, 1, 49.99885, 36.23391);

    [Fact]
    public async Task EveryoneSeesAPlaceAndItsAuthorOrAnAdministratorChangesIt()
    {
        await using var fixture = await CreateAsync();
        var (author, other, admin) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer), await fixture.SignInAsync(Admin));
        var id = await AddAsync(author, new VisitInput(Day, 5, " Great ", [Organizer, Member, Outsider]));
        var seen = Assert.Single(await PlacesAsync(other));
        Assert.Equal((id, "Coffee", PlaceKind.Cafe, 1, 49.99885, 36.23391, Member, 5.0, false, false),
            (seen.Id, seen.Name, seen.Kind, seen.Price, seen.Latitude, seen.Longitude, seen.AddedBy, seen.Stars, seen.CanChange, seen.CanRemove));
        var visit = Assert.Single(seen.Visits);
        Assert.Equal((Member, Day, "Great"), (visit.UserId, visit.Day, visit.Text));
        // Neither oneself nor someone who isn't on the server.
        Assert.Equal([Organizer], visit.With);

        await RefusedAsync(other.PutAsJsonAsync(Base + $"places/{id}", Cafe, ApiJson.Options));
        await OkAsync(author.PutAsJsonAsync(Base + $"places/{id}", Cafe with { Name = "Tea", Price = null }, ApiJson.Options));
        await OkAsync(admin.PutAsJsonAsync(Base + $"places/{id}", Cafe with { Name = "Tea house", Price = null }, ApiJson.Options));
        seen = Assert.Single(await PlacesAsync(author));
        Assert.Equal(("Tea house", null, Member, true, true), (seen.Name, seen.Price, seen.AddedBy, seen.CanChange, seen.CanRemove));
    }

    [Fact]
    public async Task APlaceKeepsItsGoogleMapsLinkAndNoOther()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        const string link = "https://maps.app.goo.gl/abc";
        var id = await AddAsync(client, new VisitInput(Day, 5, null, null), Cafe with { Kind = PlaceKind.Steakhouse, Price = 4, Link = link });
        var seen = Assert.Single(await PlacesAsync(client));
        Assert.Equal((PlaceKind.Steakhouse, 4, link), (seen.Kind, seen.Price, seen.Link));
        await OkAsync(client.PutAsJsonAsync(Base + $"places/{id}", Cafe with { Link = "https://www.google.com/url?q=https://evil.example" }, ApiJson.Options));
        Assert.Null(Assert.Single(await PlacesAsync(client)).Link);
    }

    [Theory]
    [InlineData("https://maps.app.goo.gl/abc?g_st=ic", true)]
    [InlineData("https://goo.gl/maps/abc", true)]
    [InlineData("https://www.google.com.ua/maps/place/Zoo/", true)]
    [InlineData("https://maps.google.com/?cid=123", true)]
    [InlineData("https://goo.gl/abc", false)]
    [InlineData("https://www.google.com/url?q=https://evil.example", false)]
    [InlineData("https://maps.google.com/url?q=https://evil.example", false)]
    [InlineData("https://google.com.evil.example/maps/", false)]
    [InlineData("https://user@www.google.com/maps/", false)]
    [InlineData("http://www.google.com/maps/", false)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData(null, false)]
    public void OnlyLinksToGoogleMapsAreKept(string? link, bool kept) => Assert.Equal(kept ? link : null, GoogleMapsLink.Checked(link));

    [Fact]
    public async Task APlaceWithVisitsOfOthersIsRemovedOnlyByAnAdministrator()
    {
        await using var fixture = await CreateAsync();
        var (author, other, admin) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer), await fixture.SignInAsync(Admin));
        var id = await AddAsync(author, new VisitInput(Day, 5, null, null));
        await OkAsync(other.PostAsJsonAsync(Base + $"places/{id}/visits", new VisitInput(Day.AddDays(1), 2, "Closed", null), ApiJson.Options));
        var place = Assert.Single(await PlacesAsync(author));
        Assert.Equal((3.5, false), (place.Stars, place.CanRemove));
        Assert.Equal([Organizer, Member], place.Visits.Select(visit => visit.UserId));
        await RefusedAsync(other.DeleteAsync(Base + $"places/{id}"));
        await RefusedAsync(author.DeleteAsync(Base + $"places/{id}"));
        await OkAsync(admin.DeleteAsync(Base + $"places/{id}"));
        Assert.Empty(await PlacesAsync(author));

        id = await AddAsync(author, new VisitInput(Day, 4, null, [Organizer]));
        await OkAsync(author.DeleteAsync(Base + $"places/{id}"));
        Assert.Empty(await PlacesAsync(author));
    }

    [Fact]
    public async Task AVisitIsChangedByItsOwnerAndWhoeverWasMarkedCanLeaveItForGood()
    {
        await using var fixture = await CreateAsync();
        var (owner, marked, admin) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer), await fixture.SignInAsync(Admin));
        await AddAsync(owner, new VisitInput(Day, 5, null, [Organizer, Admin]));
        var visit = Assert.Single(Assert.Single(await PlacesAsync(owner)).Visits);
        string path = Base + $"places/visits/{visit.Id}";
        await RefusedAsync(marked.PutAsJsonAsync(path, new VisitInput(Day, 1, null, null), ApiJson.Options));
        await RefusedAsync(admin.PutAsJsonAsync(path, new VisitInput(Day, 1, null, null), ApiJson.Options));
        await RefusedAsync(owner.DeleteAsync(path + "/me"));
        await OkAsync(marked.DeleteAsync(path + "/me"));
        await RefusedAsync(marked.DeleteAsync(path + "/me"));

        await OkAsync(owner.PutAsJsonAsync(path, new VisitInput(Day, 3, "Again", [Organizer, Admin]), ApiJson.Options));
        visit = Assert.Single(Assert.Single(await PlacesAsync(owner)).Visits);
        Assert.Equal((3, "Again"), (visit.Stars, visit.Text));
        Assert.Equal([Admin], visit.With);

        await RefusedAsync(marked.DeleteAsync(path));
        await OkAsync(admin.DeleteAsync(path));
        var place = Assert.Single(await PlacesAsync(owner));
        Assert.Empty(place.Visits);
        Assert.Null(place.Stars);
    }

    [Fact]
    public async Task WrongPlacesAndVisitsAreRefused()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        var good = new VisitInput(Day, 5, null, null);
        foreach (var input in new NewPlaceInput[]
                 {
                     new(Cafe with { Name = " " }, good), new(Cafe with { Latitude = 86 }, good), new(Cafe with { Longitude = -181 }, good), new(Cafe with { Price = 5 }, good),
                     new(Cafe, good with { Stars = 0 }), new(Cafe, good with { Stars = 6 }), new(Cafe, good with { Day = Day.AddDays(10) })
                 })
            Assert.False((await client.PostAsJsonAsync(Base + "places", input, ApiJson.Options)).IsSuccessStatusCode);
        Assert.Empty(await PlacesAsync(client));
        await RefusedAsync(client.PostAsJsonAsync(Base + $"places/{Guid.NewGuid()}/visits", good, ApiJson.Options));
    }

    [Theory]
    [InlineData("https://www.google.com/maps/place/Kharkiv+Zoo/@50.001,36.22,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d50.0029!4d36.2262", "Kharkiv Zoo", 50.0029, 36.2262)]
    [InlineData("https://www.google.com/maps/@49.9935,36.2304,15z", null, 49.9935, 36.2304)]
    [InlineData("https://maps.google.com/?q=49.99,36.23", null, 49.99, 36.23)]
    [InlineData("https://www.google.com/maps/search/?api=1&query=-33.8568%2C151.2153", null, -33.8568, 151.2153)]
    [InlineData("https://www.google.com/maps/place/%D0%9B%D1%8C%D0%B2%D1%96%D0%B2/data=!4m2!3m1!1s0x0:0x0", "Львів", null, null)]
    [InlineData("https://maps.google.com?q=Coffee,+Sumska+St+1&ftid=0x0:0x0", "Coffee, Sumska St 1", null, null)]
    [InlineData("https://www.google.com/maps/place/49.99,36.23/@50.1,36.4,17z", null, 49.99, 36.23)]
    [InlineData("https://www.google.com/maps/place/%D0%9C%D0%B5%D0%BD%D1%96+%D0%B1%D0%B8+%D0%BC'%D1%8F%D1%81%D0%B0/@50.0030688,36.2472513,17z/data=!3m1!4b1!4m6!3m5!1s0x4127a0c2df3b4e5b:0x8f7a64180add1be2!8m2!3d50.0030688!4d36.2472513!16s%2Fg%2F11hbbzf906?entry=ttu", "Мені би м'яса", 50.0030688, 36.2472513)]
    [InlineData("https://www.google.com/maps", null, null, null)]
    public void GoogleMapsLinksAreRead(string link, string? name, double? latitude, double? longitude)
    {
        var (found, point) = PlaceFinder.Read(new Uri(link));
        Assert.Equal((name, latitude, longitude), (found, point?.Latitude, point?.Longitude));
    }

    [Fact]
    public async Task ShortLinksAreFollowedButOnlyWithinGoogle()
    {
        var web = new FakeWeb(address => address.Host switch
        {
            "maps.app.goo.gl" when address.AbsolutePath == "/good" => "https://consent.google.com/m?continue=https%3A%2F%2Fwww.google.com%2Fmaps%2Fplace%2FZoo%2Fdata%3D!3d50.5!4d36.5&gl=UA",
            "maps.app.goo.gl" => "http://localhost/secret",
            _ => null
        });
        using var finder = new PlaceFinder(web, TimeProvider.System, NullLogger<PlaceFinder>.Instance);
        Assert.Equal(new FoundPlace("Zoo", null, 50.5, 36.5, "https://maps.app.goo.gl/good"), Assert.Single((await finder.FindAsync("Zoo https://maps.app.goo.gl/good", "en"))!));
        Assert.Empty((await finder.FindAsync("https://maps.app.goo.gl/bad", "en"))!);
        Assert.Empty((await finder.FindAsync("https://google.com.evil.example/maps/@1.5,2.5,3z", "en"))!);
        Assert.Empty((await finder.FindAsync("http://169.254.169.254/latest", "en"))!);
        Assert.All(web.Asked, address => Assert.Equal("maps.app.goo.gl", address.Host));
        Assert.Equal(new FoundPlace(null, null, 49.5, 36.25), Assert.Single((await finder.FindAsync("49.5, 36.25", "en"))!));
    }

    [Fact]
    public async Task ANameIsAskedOnceAndASilentServiceIsNotAnEmptyAnswer()
    {
        var web = new FakeWeb(_ => null) { Body = """[{"name":"Derzhprom","display_name":"Derzhprom, Kharkiv","lat":"50.0066","lon":"36.2273"}]""" };
        using var finder = new PlaceFinder(web, TimeProvider.System, NullLogger<PlaceFinder>.Instance);
        for (int time = 0; time < 2; time++)
            Assert.Equal(new FoundPlace("Derzhprom", "Derzhprom, Kharkiv", 50.0066, 36.2273), Assert.Single((await finder.FindAsync("derzhprom & co", "uk"))!));
        Assert.Equal("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=uk&q=derzhprom%20%26%20co", Assert.Single(web.Asked).AbsoluteUri);
        web.Body = null;
        Assert.Null(await finder.FindAsync("something else", "uk"));
    }

    [Theory]
    [InlineData("\"Мені би м'яса\" вулиця Григорія Сковороди, 74, Харків, 61000", "Мені би м'яса", "вулиця Григорія Сковороди, 74, Харків, 61000")]
    [InlineData("Мені би м’яса, вул. Сковороди 74, Харків", "Мені би м’яса", "вул. Сковороди 74, Харків")]
    [InlineData("Coffee, Sumska St 1, Kharkiv", "Coffee", "Sumska St 1, Kharkiv")]
    [InlineData("Мені би м'яса, Харків", null, null)]
    [InlineData("вулиця Сумська, Харків", null, null)]
    [InlineData("Derzhprom", null, null)]
    public void ANameBeforeAnAddressIsToldApart(string text, string? name, string? address) =>
        Assert.Equal((name, address), PlaceFinder.Split(text) is [var first, ..] ? first : (null, (string?)null));

    [Fact]
    public async Task AnAddressIsFoundWithANameThatTheMapDoesNotKnow()
    {
        var web = new FakeWeb(_ => null)
        {
            Answer = address => Uri.UnescapeDataString(address.Query).EndsWith("q=Sumska St 1, Kharkiv", StringComparison.Ordinal)
                ? """[{"name":"Shop","display_name":"Shop, 1, Sumska Street, Kharkiv","lat":"50.5002","lon":"36.5001"},{"name":"","display_name":"1, Sumska Street, Kharkiv","lat":"50.5","lon":"36.5"}]""" : "[]"
        };
        using var finder = new PlaceFinder(web, TimeProvider.System, NullLogger<PlaceFinder>.Instance);
        var place = new FoundPlace("Coffee", "1, Sumska Street, Kharkiv", 50.5, 36.5);
        Assert.Equal(place, Assert.Single((await finder.FindAsync("Coffee, Sumska St 1, Kharkiv", "en"))!));
        // What Google Maps' Share button gives on a phone leads to such an address too.
        Assert.Equal(place with { Link = "https://maps.google.com/?q=Coffee,+Sumska+St+1,+Kharkiv&ftid=0x0:0x0" }, Assert.Single((await finder.FindAsync("https://maps.google.com?q=Coffee,+Sumska+St+1,+Kharkiv&ftid=0x0:0x0", "en"))!));
        Assert.Equal(2, web.Asked.Count(address => address.Host == "nominatim.openstreetmap.org"));
        Assert.Empty((await finder.FindAsync("Coffee, Kharkiv", "en"))!);
    }

    private static async Task<Guid> AddAsync(HttpClient client, VisitInput visit, PlaceInput? place = null)
    {
        var answer = await client.PostAsJsonAsync(Base + "places", new NewPlaceInput(place ?? Cafe, visit), ApiJson.Options);
        Assert.Equal(HttpStatusCode.OK, answer.StatusCode);
        return (await answer.Content.ReadFromJsonAsync<PlaceAdded>(ApiJson.Options))!.Id;
    }

    private static async Task<PlaceCard[]> PlacesAsync(HttpClient client) => (await client.GetFromJsonAsync<PlaceCard[]>(Base + "places", ApiJson.Options))!;

    private static async Task OkAsync(Task<HttpResponseMessage> answer) => Assert.Equal(HttpStatusCode.NoContent, (await answer).StatusCode);

    private static async Task RefusedAsync(Task<HttpResponseMessage> answer) => Assert.Equal(HttpStatusCode.UnprocessableEntity, (await answer).StatusCode);

    /// <summary>Redirects as told; otherwise answers with the body, or with an error without one.</summary>
    private sealed class FakeWeb(Func<Uri, string?> redirect) : HttpMessageHandler, IHttpClientFactory
    {
        public List<Uri> Asked { get; } = [];
        public string? Body { get; set; }
        public Func<Uri, string>? Answer { get; init; }

        public HttpClient CreateClient(string name) => new(this, false);

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Asked.Add(request.RequestUri!);
            var answer = new HttpResponseMessage(HttpStatusCode.InternalServerError);
            if (redirect(request.RequestUri!) is { } next)
            {
                answer.StatusCode = HttpStatusCode.Found;
                answer.Headers.Location = new Uri(next);
            }
            else if ((Answer?.Invoke(request.RequestUri!) ?? Body) is { } body)
            {
                answer.StatusCode = HttpStatusCode.OK;
                answer.Content = new StringContent(body);
            }
            return Task.FromResult(answer);
        }
    }
}
