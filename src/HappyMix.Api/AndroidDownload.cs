using HappyMix.Application.Abstractions.Dashboard;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;

namespace HappyMix.Api;

/// <summary>
/// The Android app, for members of a server only: it has the site's address inside, so it isn't in the public image.
/// The deployment puts it next to the database (<c>deploy/deploy.sh</c>).
/// </summary>
public static class AndroidDownload
{
    public const string Path = "/download/android";

    /// <summary>Where the app is, whether it is there or not.</summary>
    public static string File(IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(configuration);
        return System.IO.Path.Combine(System.IO.Path.GetDirectoryName(System.IO.Path.GetFullPath(configuration["Storage:DatabasePath"] ?? "data/happymix.db"))!, "android", "happymix.apk");
    }

    public static void MapAndroidDownload(this IEndpointRouteBuilder endpoints) =>
        endpoints.MapGet(Path, async (HttpContext http, IConfiguration configuration, IDashboardDiscord discord) =>
        {
            if (SiteUser.Id(http.User) is not { } user || (await discord.ListServersAsync(user, http.RequestAborted)).Count == 0)
                return Results.StatusCode(StatusCodes.Status403Forbidden);
            string file = File(configuration);
            if (!System.IO.File.Exists(file))
                return Results.NotFound();
            http.Response.Headers.CacheControl = "private, no-cache";
            return Results.File(file, "application/vnd.android.package-archive", "HappyMix.apk", System.IO.File.GetLastWriteTimeUtc(file), enableRangeProcessing: true);
        }).RequireAuthorization().ExcludeFromDescription();
}
