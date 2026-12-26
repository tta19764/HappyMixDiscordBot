using System.Text;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace HappyMix.Application.Barotrauma;

/// <summary>Reads links and the game's own files, and writes a list the game can load.</summary>
public static partial class ModRules
{
    public const int MostMods = 200, MostText = 200_000, MostNote = 500;

    /// <summary>
    /// The Workshop ids in what someone pasted: links, bare numbers, a list saved by the game (ModLists/*.xml) or its
    /// settings (config_player.xml), in the order they stand there.
    /// </summary>
    public static IReadOnlyList<string> Ids(string text) => Id().Matches(text)
        .Select(match => match.Groups.Values.Skip(1).First(group => group.Success).Value).Distinct(StringComparer.Ordinal).ToArray();

    [GeneratedRegex(@"[?&]id=(\d{6,20})\b|<Workshop\b[^>]*?\bid\s*=\s*""(\d{6,20})""|WorkshopMods[\\/]Installed[\\/](\d{6,20})\b|(?<![\w=""/\\.-])(\d{8,20})(?![\w""/\\.-])", RegexOptions.IgnoreCase, 1000)]
    private static partial Regex Id();

    /// <summary>
    /// The game's own format, for its ModLists folder. The game turns on those of them that are installed, in this
    /// order; it doesn't download the rest.
    /// </summary>
    public static string File(string name, IEnumerable<(string Id, string Title)> mods)
    {
        var root = new XElement("mods", new XAttribute("name", Clean(name)), new XElement("Vanilla"),
            mods.Select(mod => new XElement("Workshop", new XAttribute("name", Clean(mod.Title)), new XAttribute("id", mod.Id))));
        return "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n" + root.ToString() + "\n";
    }

    /// <summary>A name for the file that every system takes. The game shows the file by it.</summary>
    public static string FileName(string name)
    {
        var safe = new StringBuilder();
        foreach (char letter in name.Trim())
            safe.Append(char.IsLetterOrDigit(letter) || letter is ' ' or '-' or '_' ? letter : ' ');
        string result = string.Join(' ', safe.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries));
        return (result.Length == 0 ? "HappyMix" : result.Length > 60 ? result[..60].Trim() : result) + ".xml";
    }

    /// <summary>The start of a description without Steam's markup and links.</summary>
    public static string About(string? description)
    {
        string plain = Space().Replace(Link().Replace(Markup().Replace(description ?? "", " "), ""), " ").Trim();
        if (plain.Length <= 220)
            return plain;
        int end = plain.LastIndexOf(' ', 220);
        return plain[..(end > 100 ? end : 220)] + "…";
    }

    private static string Clean(string text) => new(text.Where(XmlConvert.IsXmlChar).ToArray());

    [GeneratedRegex(@"\[(img|previewyoutube)[^\]]*\].*?\[/\1\]|\[/?[a-z*][^\]]*\]|\[\*\]", RegexOptions.IgnoreCase | RegexOptions.Singleline, 1000)]
    private static partial Regex Markup();

    [GeneratedRegex(@"https?://\S+", RegexOptions.IgnoreCase, 1000)]
    private static partial Regex Link();

    [GeneratedRegex(@"\s+", RegexOptions.None, 1000)]
    private static partial Regex Space();
}
