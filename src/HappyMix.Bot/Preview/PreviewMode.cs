using Discord.WebSocket;
using HappyMix.Application.Abstractions.Media;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace HappyMix.Bot.Preview;

/// <summary>
/// Local preview: HappyMix runs against a pretend Discord (<see cref="PreviewWorld"/>) with its own database and sample
/// data, so new pages can be tried without a bot token, without Discord sign-in, and without touching production.
/// Only the "Preview" environment turns it on (<c>dotnet run --launch-profile Preview</c>).
/// </summary>
public static class PreviewMode
{
    public const string EnvironmentName = "Preview";

    public static bool Enabled(IConfiguration configuration) => configuration.GetValue<bool>("Preview:Enabled");

    /// <summary>
    /// A made-up bot token in the shape Discord.Net checks (the bot id, then filler). Built here rather than kept in a
    /// settings file, so no token-like text is committed and a real token from the environment is never used.
    /// </summary>
    public static string Token =>
        Convert.ToBase64String(System.Text.Encoding.ASCII.GetBytes(PreviewWorld.Id(PreviewWorld.BotId))).TrimEnd('=') + ".preview." + new string('x', 50);

    /// <summary>Points Discord.Net at the in-process fake gateway and REST API, and adds the sample-data seeder.</summary>
    public static void AddPreview(this IServiceCollection services, DiscordSocketConfig config)
    {
        var world = new PreviewWorld();
        var outbox = new PreviewOutbox();
        services.TryAddSingleton(world);
        services.TryAddSingleton(outbox);
        config.RestClientProvider = _ => new FakeDiscordRest(world, outbox);
        config.WebSocketProvider = () => new FakeDiscordGateway(world);
        config.GatewayHost = "wss://preview.invalid";
        services.AddHostedService<PreviewSeeder>();
        // The soundpad: no real voice connection and no ffmpeg; sounds "play" for their length in silence.
        services.AddSingleton<HappyMix.Bot.Services.IVoiceLink, PreviewVoice>();
        services.AddSingleton<HappyMix.Application.Abstractions.Soundpad.ISoundCodec, PreviewVoice>();
        services.AddSingleton<HappyMix.Bot.Services.IServerEmotes, PreviewEmotes>();
        // Every HttpClient gets the PandaScore stand-in; it answers only requests to api.pandascore.co.
        services.ConfigureAll<Microsoft.Extensions.Http.HttpClientFactoryOptions>(options =>
            options.HttpMessageHandlerBuilderActions.Add(builder => builder.AdditionalHandlers.Insert(0, new PreviewPandaScore())));
        // OddsLink: coefficients of the same sample series.
        services.ConfigureAll<Microsoft.Extensions.Http.HttpClientFactoryOptions>(options =>
            options.HttpMessageHandlerBuilderActions.Add(builder => builder.AdditionalHandlers.Insert(0, new PreviewOddsLink())));
        // The same for the Riot API and Data Dragon's champion list: made-up League of Legends accounts and matches.
        services.ConfigureAll<Microsoft.Extensions.Http.HttpClientFactoryOptions>(options =>
            options.HttpMessageHandlerBuilderActions.Add(builder => builder.AdditionalHandlers.Insert(0, new PreviewRiot())));
        // OpenDota: Dota 2 accounts and matches for the same Steam accounts.
        services.ConfigureAll<Microsoft.Extensions.Http.HttpClientFactoryOptions>(options =>
            options.HttpMessageHandlerBuilderActions.Add(builder => builder.AdditionalHandlers.Insert(0, new PreviewOpenDota())));
        // STRATZ: win and pick rates of heroes, for the Dota 2 meta.
        services.AddSingleton<HappyMix.Application.Abstractions.Stats.IHeroMetaSource, PreviewHeroMeta>();
        // Hearthstone Battlegrounds: a few dozen cards and two patches.
        services.AddSingleton<HappyMix.Application.Hearthstone.IBattlegroundsSource, PreviewBattlegrounds>();
        // The cover of League of Legends, for groups that play it.
        if (services.LastOrDefault(service => service.ServiceType == typeof(IMediaCatalog)) is { ImplementationType: { } catalog })
            services.AddSingleton<IMediaCatalog>(provider => new PreviewMedia((IMediaCatalog)ActivatorUtilities.CreateInstance(provider, catalog)));
        // AniList: this season's and the next season's anime.
        services.ConfigureAll<Microsoft.Extensions.Http.HttpClientFactoryOptions>(options =>
            options.HttpMessageHandlerBuilderActions.Add(builder => builder.AdditionalHandlers.Insert(0, new PreviewAniList())));
        // When the titles on watchlists come out. It asks the one above, so it stays after it.
        services.ConfigureAll<Microsoft.Extensions.Http.HttpClientFactoryOptions>(options =>
            options.HttpMessageHandlerBuilderActions.Add(builder => builder.AdditionalHandlers.Insert(0, new PreviewReleases())));
        // Steam news of the games on the Game news page.
        services.ConfigureAll<Microsoft.Extensions.Http.HttpClientFactoryOptions>(options =>
            options.HttpMessageHandlerBuilderActions.Add(builder => builder.AdditionalHandlers.Insert(0, new PreviewSteamNews())));
        // The Steam Workshop: a few made-up Barotrauma mods and a collection of them.
        services.ConfigureAll<Microsoft.Extensions.Http.HttpClientFactoryOptions>(options =>
            options.HttpMessageHandlerBuilderActions.Add(builder => builder.AdditionalHandlers.Insert(0, new PreviewWorkshop())));
        // FACEIT: a CS2 account for a few of the seeded Steam accounts, for the CS2 Members tab.
        services.ConfigureAll<Microsoft.Extensions.Http.HttpClientFactoryOptions>(options =>
            options.HttpMessageHandlerBuilderActions.Add(builder => builder.AdditionalHandlers.Insert(0, new PreviewFaceit())));
        // Nova Poshta: made-up parcels for the Parcels page.
        services.ConfigureAll<Microsoft.Extensions.Http.HttpClientFactoryOptions>(options =>
            options.HttpMessageHandlerBuilderActions.Add(builder => builder.AdditionalHandlers.Insert(0, new PreviewNovaPoshta())));
        // OpenStreetMap's search and Google's short links, for adding places.
        services.ConfigureAll<Microsoft.Extensions.Http.HttpClientFactoryOptions>(options =>
            options.HttpMessageHandlerBuilderActions.Add(builder => builder.AdditionalHandlers.Insert(0, new PreviewPlaces())));
        // And Steam inventories and market prices: a small made-up catalog for the inventory page.
        services.ConfigureAll<Microsoft.Extensions.Http.HttpClientFactoryOptions>(options =>
            options.HttpMessageHandlerBuilderActions.Add(builder => builder.AdditionalHandlers.Insert(0, new PreviewSteamMarket())));
    }
}
