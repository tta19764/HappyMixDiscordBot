using System.Globalization;
using System.Text;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Domain.Esports;

namespace HappyMix.Application.Esports;

/// <summary>Finds a series of the schedule among the bookmakers' ones. The two services share no ids, only names and times.</summary>
public static class BookmakerLines
{
    /// <summary>How far apart the two services' starts of one series may be.</summary>
    public static readonly TimeSpan Apart = TimeSpan.FromHours(6);
    private static readonly string[] Common = ["team", "esports", "esport", "gaming", "clan", "club"];

    /// <summary>What each team pays, by its id; null when the bookmakers don't have this series.</summary>
    public static IReadOnlyDictionary<long, decimal>? Find(IEnumerable<BookmakerLine> lines, EsportsMatch match)
    {
        if (match.BeginAt is not { } begin || match.Opponents.Count != 2)
            return null;
        var (one, two) = (match.Opponents.First(), match.Opponents.Last());
        foreach (var line in lines.Where(line => (line.Start - begin).Duration() <= Apart).OrderBy(line => (line.Start - begin).Duration()))
        {
            if (Same(one, line.Home) && Same(two, line.Away))
                return new Dictionary<long, decimal> { [one.Id] = line.HomePays, [two.Id] = line.AwayPays };
            if (Same(one, line.Away) && Same(two, line.Home))
                return new Dictionary<long, decimal> { [one.Id] = line.AwayPays, [two.Id] = line.HomePays };
        }
        return null;
    }

    private static bool Same(EsportsOpponent team, string name)
    {
        string other = Plain(name);
        return other.Length > 0 && (Plain(team.Name) == other || team.Acronym is { } acronym && Plain(acronym) == other);
    }

    /// <summary>"Team Spirit", "Spirit" and "SPIRIT eSports" are the same; "Spirit Academy" isn't. "Natus Vincere Junior" is "NAVI Jr".</summary>
    private static string Plain(string name)
    {
        var letters = new StringBuilder();
        foreach (char letter in name.ToLowerInvariant().Normalize(NormalizationForm.FormD))
            if (CharUnicodeInfo.GetUnicodeCategory(letter) != UnicodeCategory.NonSpacingMark)
                letters.Append(char.IsLetterOrDigit(letter) ? letter : ' ');
        string[] words = letters.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries);
        string[] own = words.Except(Common).ToArray();
        string plain = string.Concat((own.Length > 0 ? own : words).Select(word => word is "junior" or "juniors" or "jrs" ? "jr" : word));
        // Written in full by one service and short by the other, also in the names of their second teams, where the short name doesn't help.
        return plain.Replace("natusvincere", "navi", StringComparison.Ordinal);
    }
}
