using System.Globalization;

namespace HappyMix.Api;

/// <summary>A notice's words in the current language, for the bell and for phones.</summary>
public static class NoticeText
{
    public static string Of(string kind, IReadOnlyList<string> args, Func<string, object[], string> translate)
    {
        ArgumentNullException.ThrowIfNull(args);
        ArgumentNullException.ThrowIfNull(translate);
        return translate("Notice_" + kind, args.Select(value => (object)Argument(value, translate)).ToArray());
    }

    /// <summary>Dates are kept as yyyy-MM-dd and titles as text keys.</summary>
    private static string Argument(string value, Func<string, object[], string> translate) =>
        DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day) ? day.ToString("d MMMM", CultureInfo.CurrentCulture)
            : value.StartsWith("Title_", StringComparison.Ordinal) || value.StartsWith("App_Look_", StringComparison.Ordinal) ? translate(value, []) : value;
}
