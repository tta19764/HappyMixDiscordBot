using System.Security.Claims;
using HappyMix.Api;
using HappyMix.Application;
using HappyMix.Bot.Configuration;
using HappyMix.Bot.Web;
using HappyMix.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;

var builder = WebApplication.CreateBuilder(args);
if (HappyMix.Bot.Preview.PreviewMode.Enabled(builder.Configuration) && !builder.Environment.IsEnvironment(HappyMix.Bot.Preview.PreviewMode.EnvironmentName))
    throw new InvalidOperationException("Preview:Enabled is only allowed in the Preview environment.");
if (HappyMix.Bot.Preview.PreviewMode.Enabled(builder.Configuration))
    builder.Configuration["Discord:Token"] = HappyMix.Bot.Preview.PreviewMode.Token;
builder.Services.AddApplication().AddInfrastructure(builder.Configuration).AddBot(builder.Configuration);
var web = builder.Configuration.GetSection("Dashboard");
bool enabled = web.GetValue<bool>("Enabled");
if (enabled)
{
    builder.Services.AddDashboardText();
    if (web["KeyDirectory"] is { Length: > 0 } keyDirectory)
        builder.Services.AddDataProtection()
            .SetApplicationName("HappyMix.Dashboard")
            .PersistKeysToFileSystem(new DirectoryInfo(keyDirectory));

    // Answers are mostly repeated names of fields: a tenth of the size when compressed. The cookie isn't sent by other sites'
    // pages (SameSite), so nobody can guess what is in an answer from its size.
    builder.Services.AddResponseCompression(options =>
    {
        options.EnableForHttps = true;
        options.MimeTypes = [.. Microsoft.AspNetCore.ResponseCompression.ResponseCompressionDefaults.MimeTypes, "application/problem+json", "image/svg+xml"];
    });
    builder.Services.AddControllers().AddHappyMixApi();
    builder.Services.AddSingleton<IApiHost, DashboardApiHost>();
    builder.Services.AddSingleton<HappyMix.Application.Abstractions.Dashboard.IDashboardDiscord, DashboardDiscord>();
    builder.Services.AddTransient(DashboardApiHost.EsportsSetup);
    builder.Services.AddSingleton<HappyMix.Application.Abstractions.Dashboard.IServerAdministration, HappyMix.Bot.Services.ServerAdministration>();
    builder.Services.AddSingleton<HappyMix.Application.Abstractions.Roles.IServerRoles, HappyMix.Bot.Services.DiscordServerRoles>();
    builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
        .AddCookie(options =>
        {
            // The preview has no Discord sign-in: its page lets you pick a sample member.
            options.LoginPath = HappyMix.Bot.Preview.PreviewMode.Enabled(builder.Configuration) ? "/preview" : "/login";
            // "Keep me signed in" makes the cookie persistent; either way the sign-in renews while it is used and
            // ends after 30 days without a visit. Without it, the browser drops the cookie when it closes.
            options.ExpireTimeSpan = TimeSpan.FromDays(30);
            options.SlidingExpiration = true;
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.Events.OnValidatePrincipal = HappyMix.Bot.Web.DiscordProfileClaims.ValidateAsync;
            options.Cookie.SecurePolicy = builder.Environment.IsDevelopment()
                ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
            options.AnswerApiCallsWithStatusCodes();
        })
        .AddPhoneSignIns()
        .AddOAuth("Discord", options =>
        {
            options.ClientId = web["ClientId"] ?? "";
            options.ClientSecret = web["ClientSecret"] ?? "";
            options.CallbackPath = "/signin-discord";
            options.AuthorizationEndpoint = "https://discord.com/oauth2/authorize";
            options.TokenEndpoint = "https://discord.com/api/v10/oauth2/token";
            options.UserInformationEndpoint = "https://discord.com/api/v10/users/@me";
            options.Scope.Add("identify");
            // Connected accounts, so My games can offer the Steam account already connected to Discord.
            options.Scope.Add("connections");
            options.UsePkce = true;
            options.ClaimActions.MapJsonKey(ClaimTypes.NameIdentifier, "id");
            options.ClaimActions.MapJsonKey(ClaimTypes.Name, "username");
            options.Events.OnCreatingTicket = HappyMix.Bot.Web.DiscordProfileClaims.OnCreatingTicketAsync;
            // Someone who already allowed HappyMix goes straight back without Discord's "Authorize" screen; Discord
            // still asks when the app needs scopes the person hasn't granted yet.
            options.Events.OnRedirectToAuthorizationEndpoint = context =>
            {
                context.Response.Redirect(Microsoft.AspNetCore.WebUtilities.QueryHelpers.AddQueryString(context.RedirectUri, "prompt", "none"));
                return Task.CompletedTask;
            };
        });
    if (string.IsNullOrWhiteSpace(web["ClientId"]) || string.IsNullOrWhiteSpace(web["ClientSecret"]))
        throw new InvalidOperationException("Dashboard Discord OAuth credentials are required when enabled.");

    if (System.Net.IPAddress.TryParse(web["TrustedProxy"], out var proxy))
        builder.Services.Configure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedProto;
            options.KnownProxies.Add(proxy);
        });
}

await using var app = builder.Build();
if (enabled)
{
    app.UseForwardedHeaders();
    app.UseSiteFiles(app.Environment.ContentRootPath);
    app.UseResponseCompression();
    app.UseRequestLocalization(new RequestLocalizationOptions()
        .SetDefaultCulture("en")
        .AddSupportedCultures("en", "uk", "ru")
        .AddSupportedUICultures("en", "uk", "ru"));
    app.UseErrorPages();
    // Files asked for with a version (?v=) never change under the same address: browsers keep them a year.
    app.UseStaticFiles(new StaticFileOptions
    {
        OnPrepareResponse = context =>
        {
            if (context.Context.Request.Query.ContainsKey("v"))
                context.Context.Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        }
    });
    app.UseHappyMixApiErrors();
    app.UseRouting();
    app.UseAuthentication();
    app.UseAuthorization();
    app.UseOldAddresses();
    app.MapControllers();
    app.MapHappyMixApiDocument();
    app.MapSite(app.Environment.ContentRootPath);
    app.MapAndroidDownload();
}

await app.Services.InitializeDatabaseAsync();
await app.RunAsync();
