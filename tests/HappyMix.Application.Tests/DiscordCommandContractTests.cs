using System.Globalization;
using Discord.Interactions;
using HappyMix.Application;
using HappyMix.Bot.Configuration;
using HappyMix.Bot.Interactions;
using HappyMix.Bot.Web;
using HappyMix.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests;

public sealed class DiscordCommandContractTests
{
    [Fact]
    public async Task EveryCommandHasValidDiscordTextLengthsAndUnicode()
    {
        using var services = CreateServices();
        var interactions = await LoadAsync(services);
        var errors = new List<string>();
        foreach (var module in interactions.Modules)
        {
            foreach (var command in module.SlashCommands)
            {
                Check(command.Description, 100, command.Name + " description", errors);
                foreach (var parameter in command.Parameters)
                {
                    if (!string.IsNullOrEmpty(parameter.Description))
                        Check(parameter.Description, 100, command.Name + "/" + parameter.Name + " description", errors);
                    foreach (var choice in parameter.Choices)
                        Check(choice.Name, 100, command.Name + "/" + parameter.Name + " choice", errors);
                }
            }
        }
        Assert.True(errors.Count == 0, string.Join("\n", errors));
    }

    [Fact]
    public async Task EveryHelpTextIsTranslated()
    {
        using var services = CreateServices();
        var catalog = CommandHelp.Read(await LoadAsync(services));
        // Discord fills in the option's name where there is no description.
        var texts = catalog.SelectMany(command => new[] { CommandHelp.Flow(command.Group), command.Description, command.Flow }
            .Concat(command.Options.Where(option => option.Description != option.Name).Select(option => option.Description)))
            .Where(text => !string.IsNullOrEmpty(text)).Distinct().ToArray();
        var missing = texts.Where(text => HelpLanguages.Any(language =>
            !DashboardText.Entries(CultureInfo.GetCultureInfo(language)).Any(entry => entry.Key == DashboardLocalization.KeyFor(text)))).ToArray();
        Assert.True(missing.Length == 0, string.Join("\n", missing));
    }

    [Fact]
    public async Task HelpFitsOneMessageAndHidesAdministratorCommands()
    {
        using var services = CreateServices();
        var interactions = await LoadAsync(services);
        var catalog = CommandHelp.Read(interactions);
        // Room for the link to the feature guide.
        const int limit = CommandHelp.MessageLength - 200;
        Assert.All(HelpTopicAutocomplete.Topics(catalog, "").Append(""), topic => Assert.InRange(CommandHelp.Answer(catalog, topic)!.Length, 1, limit));
        Assert.Contains("`create`", CommandHelp.Answer(catalog, null), StringComparison.Ordinal);
        Assert.Contains("(required)", CommandHelp.Answer(catalog, "/Group  invite"), StringComparison.Ordinal);
        Assert.Null(CommandHelp.Answer(catalog, "ping"));
        Assert.All(catalog.Select(command => command.Group).Distinct().Where(group => group != CommandHelp.General),
            group => Assert.NotEqual(CommandHelp.Flow(CommandHelp.General), CommandHelp.Flow(group)));

        Assert.Equal(["guest-invite", "settings channel", "settings notifications", "settings show"],
            catalog.Where(command => command.Administrator).Select(command => command.Path));
        var member = System.Reflection.DispatchProxy.Create<Discord.IUser, NoCalls>();
        Assert.DoesNotContain(HelpTopicAutocomplete.Visible(interactions, member), command => command.Administrator);
    }

    [Fact]
    public async Task TheCommandListHasNoFillerCommands()
    {
        using var services = CreateServices();
        var paths = CommandHelp.Read(await LoadAsync(services)).Select(command => command.Path).ToArray();
        Assert.Equal(58, paths.Length);
        Assert.DoesNotContain(paths, path => path == "ping" || path.StartsWith("links ", StringComparison.Ordinal));
    }

    /// <summary>A Discord user nobody asks anything of.</summary>
    public class NoCalls : System.Reflection.DispatchProxy
    {
        protected override object? Invoke(System.Reflection.MethodInfo? targetMethod, object?[]? args) => throw new NotSupportedException(targetMethod?.Name);
    }

    private static readonly string[] HelpLanguages = ["en", "uk", "ru"];

    private static ServiceProvider CreateServices()
    {
        var configuration = new ConfigurationBuilder().Build();
        return new ServiceCollection().AddLogging().AddSingleton<IConfiguration>(configuration)
            .AddApplication().AddInfrastructure(configuration).AddBot(configuration).BuildServiceProvider();
    }

    private static async Task<InteractionService> LoadAsync(ServiceProvider services)
    {
        var interactions = services.GetRequiredService<InteractionService>();
        await interactions.AddModulesAsync(typeof(GeneralModule).Assembly, services);
        return interactions;
    }

    private static void Check(string value, int limit, string path, List<string> errors)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Length > limit || value.Contains('\uFFFD'))
            errors.Add($"{path}: invalid text length or Unicode ({value.Length} characters)");
    }
}
