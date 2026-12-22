using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.FileProviders;

namespace HappyMix.Api;

/// <summary>Serves the built React app under <c>/app</c>.</summary>
public static partial class SitePages
{
    public const string Path = "/app", Folder = "spa";
    private const string ThemeCookie = "hm_theme", SchemeCookie = "hm_scheme";

    /// <summary>The app's scripts, styles and fonts. Their names change with their content, so browsers keep them a year.</summary>
    public static void UseSiteFiles(this IApplicationBuilder app, string contentRoot)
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

    /// <summary>
    /// Leads the addresses of the pages before <c>/app</c> to the pages that replaced them, so links in Discord, notices and
    /// bookmarks keep working. The app itself knows which page that is (<c>src/lib/address.ts</c>).
    /// </summary>
    public static void UseOldAddresses(this IApplicationBuilder app) => app.Use((http, next) =>
    {
        if (!HttpMethods.IsGet(http.Request.Method) || !IsOldPage(http.Request.Path))
            return next(http);
        if (http.User.Identity?.IsAuthenticated != true)
            return http.ChallengeAsync();
        http.Response.Headers.CacheControl = "no-store";
        http.Response.Redirect(http.Request.Path == "/" ? Path : $"{Path}/open?page={Uri.EscapeDataString(http.Request.Path + http.Request.QueryString)}");
        return Task.CompletedTask;
    });

    /// <summary>Whether this is the address of a page people look at, not of a picture, a sound, a file or a part of a page.</summary>
    internal static bool IsOldPage(string? path) => path is not null && OldPage().IsMatch(path);

    [GeneratedRegex(@"^/$|^/info/?$|^/(home|availability|votes|leaderboard|profile|games|coins|game-news|soundpad|activity|logs|newcomers|dev|member-settings|links|members|groups|events)/\d+/?$"
        + @"|^/(groups|events)/\d+/(new|[0-9a-f-]{36})/?$|^/members/\d+/\d+/?$|^/profile/\d+/(links|watch)/?$|^/links/\d+/(admin|(approve|unlink)/[0-9a-f-]+)/?$"
        + @"|^/settings/\d+(/(soundpad|coins|members(/\d+)?))?/?$|^/notifications/\d+/(group|event)/[0-9a-f-]{36}/?$"
        + @"|^/clips/\d+(/(favorites|mine|mine/favorites))?/?$|^/esports/\d+(/[\w-]+)?/?$|^/game-features/\d+(/[\w-]+(/(utility|positions))?)?/?$"
        + @"|^/inventory/\d+(/\d+)?(/(items|alerts|accounts|queue|board)(/[\w-]+)?)?/?$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex OldPage();

    /// <summary>The app's page for every address under /app.</summary>
    public static void MapSite(this IEndpointRouteBuilder endpoints, string contentRoot)
    {
        string index = System.IO.Path.Combine(contentRoot, Folder, "index.html");
        endpoints.MapGet(Path + "/{**page}", async (HttpContext http, string? page) =>
        {
            if (page?.StartsWith("assets/", StringComparison.Ordinal) == true || !File.Exists(index))
                return Results.NotFound();
            http.Response.Headers.CacheControl = "no-store";
            return Results.Content(Personalize(await File.ReadAllTextAsync(index, http.RequestAborted), CultureInfo.CurrentUICulture.TwoLetterISOLanguageName,
                http.Request.Cookies[ThemeCookie], http.Request.Cookies[SchemeCookie]), "text/html; charset=utf-8");
        }).RequireAuthorization().ExcludeFromDescription();
    }

    /// <summary>
    /// Puts the language and colours in the page, so it never flashes in the wrong ones. The app's styles know the schemes;
    /// here a name only has to be safe to write into the page.
    /// </summary>
    internal static string Personalize(string html, string language, string? theme, string? scheme) => html.Replace("<html lang=\"en\">",
        $"<html lang=\"{(language is "uk" or "ru" ? language : "en")}\"{(theme is "light" or "dark" ? $" data-theme=\"{theme}\"{Scheme(scheme)}" : "")}>", StringComparison.Ordinal);

    private static string Scheme(string? name) =>
        name is { Length: > 0 and <= 30 } && name.All(letter => letter is (>= 'a' and <= 'z') or '-') ? $" data-scheme=\"{name}\"" : "";
}
