using HappyMix.Application.Abstractions.Parcels;

namespace HappyMix.Application.Parcels;

/// <summary>What counts as a number, a phone and a key, and what a change of a parcel means.</summary>
public static class ParcelRules
{
    public const int MaxOnTheWay = 40, MaxLabel = 60;

    /// <summary>A number Nova Poshta doesn't know is asked about this long: labels sometimes appear a day or two late.</summary>
    public static readonly TimeSpan WaitForLabel = TimeSpan.FromDays(14);

    /// <summary>A road seen this recently isn't asked about again.</summary>
    public static readonly TimeSpan RoadStays = TimeSpan.FromMinutes(1);

    /// <summary>Received and removed parcels are kept this long.</summary>
    public static readonly TimeSpan Keep = TimeSpan.FromDays(60);

    /// <summary>Without spaces and dashes: 14 digits, or the letters and digits of a parcel from abroad. Null when it can't be one.</summary>
    public static string? Number(string? text)
    {
        string number = new((text ?? "").Where(letter => !char.IsWhiteSpace(letter) && letter != '-').Select(char.ToUpperInvariant).ToArray());
        if (number.Length is < 10 or > 36 || !number.All(char.IsAsciiLetterOrDigit))
            return null;
        return number.All(char.IsAsciiDigit) && number.Length != 14 ? null : number.Any(char.IsAsciiDigit) ? number : null;
    }

    /// <summary>A Ukrainian mobile number as 380XXXXXXXXX, however it was typed; null when it isn't one.</summary>
    public static string? Phone(string? text)
    {
        string typed = text?.Trim() ?? "";
        if (typed.Any(letter => !char.IsAsciiDigit(letter) && !" +-()".Contains(letter, StringComparison.Ordinal)))
            return null;
        string digits = new(typed.Where(char.IsAsciiDigit).ToArray());
        return digits switch
        {
            { Length: 12 } when digits.StartsWith("380", StringComparison.Ordinal) => digits,
            { Length: 11 } when digits.StartsWith("80", StringComparison.Ordinal) => "3" + digits,
            { Length: 10 } when digits[0] == '0' => "38" + digits,
            _ => null
        };
    }

    /// <summary>+380 •• ••• 12 34: enough to recognize one's own.</summary>
    public static string? Masked(string? phone) => phone is { Length: 12 } ? $"+380 •• ••• {phone[8..10]} {phone[10..]}" : null;

    /// <summary>32 letters and digits.</summary>
    public static string? Key(string? text)
    {
        string key = (text ?? "").Trim();
        return key.Length == 32 && key.All(char.IsAsciiHexDigit) ? key.ToLowerInvariant() : null;
    }

    /// <summary>Nova Poshta's status codes.</summary>
    public static ParcelPhase Phase(int code) => code switch
    {
        3 => ParcelPhase.NotFound,
        1 or 12 => ParcelPhase.Created,
        101 => ParcelPhase.Courier,
        7 or 8 => ParcelPhase.Ready,
        9 or 10 or 11 or 106 => ParcelPhase.Received,
        2 or 102 or 103 or 105 or 111 => ParcelPhase.Problem,
        _ => ParcelPhase.Moving
    };

    /// <summary>What to tell after a parcel went from one phase to another; null when it isn't worth a message.</summary>
    public static ParcelMessage? News(ParcelPhase before, ParcelPhase now) => before == now ? null : now switch
    {
        ParcelPhase.Moving or ParcelPhase.Courier => ParcelMessage.Moving,
        ParcelPhase.Ready => ParcelMessage.Ready,
        ParcelPhase.Received => ParcelMessage.Received,
        ParcelPhase.Problem => ParcelMessage.Problem,
        _ => null
    };

    public static bool Wants(this ParcelNews news, ParcelMessage message) => message switch
    {
        ParcelMessage.Found => news.HasFlag(ParcelNews.Found),
        ParcelMessage.Moving => news.HasFlag(ParcelNews.Moving),
        ParcelMessage.Ready => news.HasFlag(ParcelNews.Ready),
        ParcelMessage.Received => news.HasFlag(ParcelNews.Received),
        ParcelMessage.Problem => news.HasFlag(ParcelNews.Problem),
        _ => true
    };

    /// <summary>The new answer; what only an answer with details had stays when this one came without.</summary>
    public static ParcelState Merge(ParcelState before, ParcelState now)
    {
        if (now.HasDetails || !before.HasDetails)
            return now;
        // Nova Poshta lost the number: keep nothing of the old answer but the details.
        return now with { Contents = before.Contents, GoodsCost = before.GoodsCost, Paid = now.Paid ?? before.Paid, HasDetails = true };
    }

    public static string TrackingUrl(string number) => $"https://novaposhta.ua/tracking/{Uri.EscapeDataString(number)}";
}
