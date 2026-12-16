using System.Text.RegularExpressions;
using HappyMix.Bot.Services;

namespace HappyMix.Application.Tests.Localization;

public sealed partial class NotificationTemplateTests
{
    [Fact]
    public void TextsWithPlacesAreNeverFilledWithNothing()
    {
        // NotificationText.Get(language, key) with no values throws for a text with {0}: such texts are passed on unfilled with Template.
        string root = Root();
        var offenders = Directory.GetFiles(Path.Combine(root, "src", "HappyMix.Bot"), "*.cs", SearchOption.AllDirectories)
            .Where(file => !file.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}", StringComparison.Ordinal))
            .SelectMany(file => NoValues().Matches(File.ReadAllText(file)).Select(match => match.Groups[1].Value))
            .Where(key => Places().IsMatch(NotificationText.Template("en", key)))
            .Distinct().ToArray();
        Assert.Empty(offenders);
        Assert.Equal("Groundless appeal: {0}", NotificationText.Template("en", "Coins_AppealUpheldNote"));
    }

    [GeneratedRegex("""NotificationText\.Get\(\s*[^,()]+,\s*"([^"]+)"\s*\)""")]
    private static partial Regex NoValues();

    [GeneratedRegex(@"\{\d")]
    private static partial Regex Places();

    private static string Root()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "HappyMixBotRootSolution.sln")))
            directory = directory.Parent;
        return directory?.FullName ?? throw new InvalidOperationException("Repository root not found.");
    }
}
