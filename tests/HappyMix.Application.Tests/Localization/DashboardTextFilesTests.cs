using System.Globalization;
using System.Text.RegularExpressions;
using HappyMix.Bot.Web;

namespace HappyMix.Application.Tests.Localization;

/// <summary>The dashboard's texts are split into one file per area; these keep the split whole.</summary>
public sealed partial class DashboardTextFilesTests
{
    private static readonly string[] Languages = ["en", "uk", "ru"], Projects = ["HappyMix.Api", "HappyMix.Bot"];

    [Fact]
    public void EveryAreaHasAFileInEveryLanguageAndNoOtherFilesExist()
    {
        string folder = Path.Combine(Root(), "src", "HappyMix.Bot", "Resources", "Web");
        var expected = DashboardText.Areas.SelectMany(area => Languages.Select(language => $"{area}.{language}.resx")).Order(StringComparer.Ordinal);
        var actual = Directory.GetFiles(folder, "*.resx").Select(Path.GetFileName).Order(StringComparer.Ordinal);
        Assert.Equal(expected, actual);
    }

    [Fact]
    public void EveryTextIsInOneAreaAndInEveryLanguage()
    {
        var english = DashboardText.Entries(CultureInfo.GetCultureInfo("en")).ToArray();
        var twice = english.GroupBy(entry => entry.Key).Where(group => group.Count() > 1).Select(group => group.Key).ToArray();
        Assert.Empty(twice);
        var areas = english.ToDictionary(entry => entry.Key, entry => entry.Area);
        foreach (string language in Languages.Skip(1))
        {
            var other = DashboardText.Entries(CultureInfo.GetCultureInfo(language)).ToArray();
            Assert.Empty(areas.Keys.Except(other.Select(entry => entry.Key)).Select(key => $"{language}: missing {key}"));
            Assert.Empty(other.Where(entry => areas.GetValueOrDefault(entry.Key) != entry.Area).Select(entry => $"{language}: {entry.Area}/{entry.Key}"));
        }
    }

    [Fact]
    public void EveryTextTheCodeAsksForExists()
    {
        var texts = DashboardText.For(CultureInfo.GetCultureInfo("en"));
        string source = Path.Combine(Root(), "src");
        var missing = Projects.SelectMany(project => Directory.GetFiles(Path.Combine(source, project), "*.cs", SearchOption.AllDirectories))
            .Where(file => !file.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}", StringComparison.Ordinal))
            .SelectMany(file => TextKey().Matches(File.ReadAllText(file)).Select(match => (File: Path.GetFileName(file), Key: match.Groups["key"].Value)))
            .Where(use => !texts.ContainsKey(use.Key)).Select(use => $"{use.File}: {use.Key}").Distinct().ToArray();
        Assert.Empty(missing);
    }

    [GeneratedRegex("""(NotificationText\.(Get|Template)\([\w.]+, |\bTranslate\(|\bT\(|(?<!\w)Text\()"(?<key>[A-Z][A-Za-z0-9]*_[A-Za-z0-9_]*[A-Za-z0-9])"[,)]""")]
    private static partial Regex TextKey();

    private static string Root()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "HappyMixBotRootSolution.sln")))
            directory = directory.Parent;
        return directory?.FullName ?? throw new InvalidOperationException("Repository root not found.");
    }
}
