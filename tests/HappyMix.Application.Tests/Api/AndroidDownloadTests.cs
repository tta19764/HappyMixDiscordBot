using System.Net;
using HappyMix.Api;
using HappyMix.Bot.Jobs;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Api;

public sealed class AndroidDownloadTests
{
    [Fact]
    public async Task OnlyMembersGetTheApp()
    {
        await using var api = await ApiFixture.CreateAsync();
        var member = await api.SignInAsync(ApiFixture.Member);
        Assert.Equal(HttpStatusCode.NotFound, (await member.GetAsync(AndroidDownload.Path)).StatusCode);

        string file = AndroidDownload.File(api.Services.GetRequiredService<IConfiguration>());
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        await File.WriteAllTextAsync(file, "the app");
        var answer = await member.GetAsync(AndroidDownload.Path);
        Assert.Equal("the app", await answer.Content.ReadAsStringAsync());
        Assert.Equal("application/vnd.android.package-archive", answer.Content.Headers.ContentType?.MediaType);
        Assert.Equal("HappyMix.apk", answer.Content.Headers.ContentDisposition?.FileNameStar);

        Assert.Equal(HttpStatusCode.Forbidden, (await (await api.SignInAsync(ApiFixture.Outsider)).GetAsync(AndroidDownload.Path)).StatusCode);
        // Someone signed out signs in first and comes back.
        var stranger = await (await api.SignInAsync(null)).GetAsync(AndroidDownload.Path);
        Assert.Equal(HttpStatusCode.Redirect, stranger.StatusCode);
        Assert.Contains("/login?ReturnUrl=%2Fdownload%2Fandroid", stranger.Headers.Location!.ToString(), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("https://site.example", true, true)]
    [InlineData("https://site.example", false, false)]
    [InlineData("http://site.example", true, false)]
    [InlineData(null, true, false)]
    public async Task TheReleasePostLeadsToTheAppWhenItIsThere(string? site, bool there, bool button)
    {
        string folder = Directory.CreateTempSubdirectory("HappyMix-tests").FullName;
        try
        {
            var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Storage:DatabasePath"] = Path.Combine(folder, "test.db"), ["Dashboard:Enabled"] = "true", ["Dashboard:PublicUrl"] = site
            }).Build();
            if (there)
            {
                Directory.CreateDirectory(Path.Combine(folder, "android"));
                await File.WriteAllTextAsync(AndroidDownload.File(config), "the app");
            }
            var found = PublishReleaseNotesJob.DownloadButton(config, "uk")?.Components.OfType<Discord.ActionRowComponent>().Single().Components.OfType<Discord.ButtonComponent>().Single();
            Assert.Equal(button ? ("Завантажити для Android", "https://site.example/download/android") : default, (found?.Label, found?.Url));
        }
        finally
        {
            Directory.Delete(folder, true);
        }
    }
}
