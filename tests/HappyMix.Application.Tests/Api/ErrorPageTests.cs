using System.Net;
using HappyMix.Bot.Web;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Logging;

namespace HappyMix.Application.Tests.Api;

/// <summary>404 and 403 as pages, for people and not for programs.</summary>
public sealed class ErrorPageTests
{
    private const string Browser = "text/html,application/xhtml+xml,*/*;q=0.8";

    [Theory]
    [InlineData("/nope", Browser, "en", 404, "This page doesn")]
    [InlineData("/nope", Browser, "uk", 404, "lang=\"uk\"")]
    [InlineData("/refused", Browser, "en", 403, "administrators")]
    [InlineData("/nope", "image/webp,*/*", "en", 404, null)]
    [InlineData("/api/nope", Browser, "en", 404, null)]
    [InlineData("/own", Browser, "en", 404, "own words")]
    public async Task PeopleGetAPage(string path, string accept, string language, int status, string? words)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Logging.ClearProviders();
        builder.Services.AddDashboardText();
        await using var app = builder.Build();
        app.UseRequestLocalization(new RequestLocalizationOptions().SetDefaultCulture("en").AddSupportedCultures("en", "uk").AddSupportedUICultures("en", "uk"));
        app.UseErrorPages();
        app.MapGet("/refused", () => Results.StatusCode(403));
        app.MapGet("/own", () => Results.Text("own words", statusCode: 404));
        await app.StartAsync();

        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("Accept", accept);
        client.DefaultRequestHeaders.Add("Accept-Language", language);
        var answer = await client.GetAsync(path);
        string body = await answer.Content.ReadAsStringAsync();

        Assert.Equal((HttpStatusCode)status, answer.StatusCode);
        if (words is null)
            Assert.Empty(body);
        else
            Assert.Contains(words, body, StringComparison.Ordinal);
        Assert.DoesNotContain("{{", body, StringComparison.Ordinal);
    }
}
