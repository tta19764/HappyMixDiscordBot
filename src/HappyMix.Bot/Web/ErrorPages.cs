using Microsoft.Extensions.Localization;

namespace HappyMix.Bot.Web;

/// <summary>Pages for addresses that don't exist (404) or aren't for this person (403), instead of the browser's own empty one.</summary>
internal static class ErrorPages
{
    /// <summary>Only for pages people look at: pictures, scripts and calls to the API keep their plain answers.</summary>
    public static void UseErrorPages(this IApplicationBuilder app) => app.Use(async (http, next) =>
    {
        await next(http);
        var answer = http.Response;
        if (answer.HasStarted || answer.StatusCode is not (StatusCodes.Status403Forbidden or StatusCodes.Status404NotFound)
            || answer.ContentType is not null || answer.ContentLength > 0 || !HttpMethods.IsGet(http.Request.Method) || http.Request.Path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase)
            || !http.Request.Headers.Accept.ToString().Contains("text/html", StringComparison.OrdinalIgnoreCase))
            return;
        answer.Headers.CacheControl = "no-store";
        answer.ContentType = "text/html; charset=utf-8";
        var text = http.RequestServices.GetRequiredService<IStringLocalizer<DashboardResources>>();
        await answer.WriteAsync(LoginPage.RenderError(text, answer.StatusCode, http.Request.Cookies["hm_theme"]), http.RequestAborted);
    });
}
