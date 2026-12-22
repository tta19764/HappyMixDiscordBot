using System.Globalization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;

namespace HappyMix.Api;

/// <summary>Serves the built React app under <c>/app</c>.</summary>
public static class NewSitePages
{
    public const string Path = "/app", Folder = "spa";
    private const string ThemeCookie = "hm_theme";

    /// <summary>The app's scripts, styles and fonts. Their names change with their content, so browsers keep them a year.</summary>
    public static void UseNewSiteFiles(this IApplicationBuilder app, string contentRoot)
    {
        string assets = System.IO.Path.Combine(contentRoot, Folder, "assets");
        if (!Directory.Exists(assets))
            return;
        app.UseStaticFiles(new StaticFileOptions
        {
            FileProvider = new PhysicalFileProvider(assets),
            RequestPath = Path + "/assets",
            OnPrepareResponse = context => context.Context.Response.Headers.CacheControl = "public, max-age=31536000, immutable"
        });
    }

    /// <summary>The app's page for every address under /app; people the new site isn't open to go to the old one.</summary>
    public static void MapNewSite(this IEndpointRouteBuilder endpoints, string contentRoot)
    {
        string index = System.IO.Path.Combine(contentRoot, Folder, "index.html");
        endpoints.MapGet(Path + "/{**page}", async (HttpContext http, IConfiguration configuration, string? page) =>
        {
            if (!NewSiteAccess.Allows(http.User, configuration))
                return Results.Redirect("/");
            if (page?.StartsWith("assets/", StringComparison.Ordinal) == true || !File.Exists(index))
                return Results.NotFound();
            http.Response.Headers.CacheControl = "no-store";
            return Results.Content(Personalize(await File.ReadAllTextAsync(index, http.RequestAborted), CultureInfo.CurrentUICulture.TwoLetterISOLanguageName,
                http.Request.Cookies[ThemeCookie]), "text/html; charset=utf-8");
        }).RequireAuthorization().ExcludeFromDescription();
    }

    /// <summary>Puts the language and theme in the page, so it never flashes in the wrong ones.</summary>
    internal static string Personalize(string html, string language, string? theme) => html.Replace("<html lang=\"en\">",
        $"<html lang=\"{(language is "uk" or "ru" ? language : "en")}\"{(theme is "light" or "dark" ? $" data-theme=\"{theme}\"" : "")}>", StringComparison.Ordinal);
}
