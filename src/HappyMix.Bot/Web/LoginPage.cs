using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.RegularExpressions;
using HappyMix.Bot.Services;
using Microsoft.Extensions.Localization;

namespace HappyMix.Bot.Web;

/// <summary>
/// The sign-in page, the only page for someone who isn't signed in: <c>Login.html</c> with its texts filled in. It works
/// without scripts and needs none of the site's files.
/// </summary>
internal static partial class LoginPage
{
    private static readonly string Template = Read("Login.html"), PhoneTemplate = Read("PhoneSignIn.html"), ErrorTemplate = Read("Error.html");

    /// <param name="theme">"light", "dark" or null for the computer's own.</param>
    /// <param name="token">The antiforgery field's name and value.</param>
    public static string Render(IStringLocalizer<DashboardResources> text, string returnUrl, bool signedOut, string? theme, (string Name, string Value) token)
    {
        string culture = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
        string template = signedOut ? Template : SignedOutPart().Replace(Template, "");
        return Placeholder().Replace(template, match => HtmlEncoder.Default.Encode(match.Groups[1].Value switch
        {
            "culture" => culture,
            "theme" => theme is "light" or "dark" ? theme : "",
            "version" => LiveHub.Version,
            "returnUrl" => returnUrl,
            "here" => returnUrl == "/" ? "/login" : "/login?returnUrl=" + Uri.EscapeDataString(returnUrl),
            "tokenName" => token.Name,
            "token" => token.Value,
            "current-en" or "current-uk" or "current-ru" => match.Groups[1].Value.EndsWith(culture, StringComparison.Ordinal) ? "true" : "false",
            var key => text[key].Value
        }));
    }

    /// <summary>The page that asks before the phone app gets in.</summary>
    public static string RenderPhone(IStringLocalizer<DashboardResources> text, string name, string challenge, string state, string? theme, (string Name, string Value) token) =>
        Placeholder().Replace(PhoneTemplate, match => HtmlEncoder.Default.Encode(match.Groups[1].Value switch
        {
            "culture" => CultureInfo.CurrentUICulture.TwoLetterISOLanguageName,
            "theme" => theme is "light" or "dark" ? theme : "",
            "version" => LiveHub.Version,
            "challenge" => challenge,
            "state" => state,
            "here" => $"/phone/sign-in?challenge={challenge}&state={state}",
            "tokenName" => token.Name,
            "token" => token.Value,
            "Phone_Lead" => text["Phone_Lead", name].Value,
            var key => text[key].Value
        }));

    /// <param name="status">403 or 404.</param>
    public static string RenderError(IStringLocalizer<DashboardResources> text, int status, string? theme) =>
        Placeholder().Replace(ErrorTemplate, match => HtmlEncoder.Default.Encode(match.Groups[1].Value switch
        {
            "culture" => CultureInfo.CurrentUICulture.TwoLetterISOLanguageName,
            "theme" => theme is "light" or "dark" ? theme : "",
            "version" => LiveHub.Version,
            "status" => status.ToString(CultureInfo.InvariantCulture),
            "title" => text[status == StatusCodes.Status403Forbidden ? "App_Refused_Title" : "App_NotFound_Title"].Value,
            "body" => text[status == StatusCodes.Status403Forbidden ? "App_Refused_Body" : "App_NotFound_Body"].Value,
            var key => text[key].Value
        }));

    private static string Read(string file)
    {
        using var stream = typeof(LoginPage).Assembly.GetManifestResourceStream("HappyMix.Bot.Web." + file)
            ?? throw new InvalidOperationException("The sign-in page is missing.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }

    [GeneratedRegex(@"\{\{([\w-]+)\}\}")]
    private static partial Regex Placeholder();

    [GeneratedRegex(@"<!-- signed out -->.*?<!-- /signed out -->", RegexOptions.Singleline)]
    private static partial Regex SignedOutPart();
}
