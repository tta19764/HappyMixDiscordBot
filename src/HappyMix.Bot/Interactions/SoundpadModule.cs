using System.Globalization;
using Discord;
using Discord.Interactions;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Application.Soundpad;
using HappyMix.Bot.Services;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Interactions;

/// <summary>The soundpad in Discord: <c>/soundpad</c> commands and the buttons of a sound panel.</summary>
[Group("soundpad", "Play the server's sounds in voice for coins.")]
[RequireContext(ContextType.Guild)]
public sealed class SoundpadModule(ISender sender, IOptions<CommunityDefaults> community) : InteractionModuleBase<SocketInteractionContext>
{
    /// <summary>Sounds on one panel page: four rows of five buttons, the fifth row holds call, leave and the page buttons.</summary>
    internal const int PageSize = 20;

    private string Language => community.Value.LanguageCode;
    private bool IsAdmin => Context.User is SocketGuildUser { GuildPermissions.Administrator: true };

    [SlashCommand("panel", "Show buttons for the server's sounds; administrators can post them for everyone.")]
    public async Task PanelAsync([Summary(description: "Post the panel for everyone in this channel (administrators only)")] bool everyone = false)
    {
        bool shared = everyone && IsAdmin;
        var (embed, components) = await PanelAsync(0);
        await RespondAsync(embed: embed, components: components, ephemeral: !shared);
    }

    [SlashCommand("play", "Play a sound in the bot's voice channel.")]
    public async Task PlayAsync([Summary(description: "The sound"), Autocomplete(typeof(SoundAutocomplete))] string sound)
    {
        await DeferAsync(ephemeral: true);
        await FollowupAsync(await PlayTextAsync(sound), ephemeral: true);
    }

    [SlashCommand("call", "Bring the bot into your voice channel.")]
    public async Task CallAsync()
    {
        await DeferAsync(ephemeral: true);
        await FollowupAsync(await CallTextAsync(), ephemeral: true);
    }

    [SlashCommand("leave", "Send the bot out of its voice channel.")]
    public async Task LeaveAsync()
    {
        await DeferAsync(ephemeral: true);
        await FollowupAsync(await LeaveTextAsync(), ephemeral: true);
    }

    /// <summary>Buttons of a sound panel: sp:play:{sound}, sp:call:0, sp:leave:0 and sp:page:{n}.</summary>
    [ComponentInteraction("sp:*:*", ignoreGroupNames: true)]
    public async Task ButtonAsync(string action, string argument)
    {
        if (Context.Interaction is not SocketMessageComponent component)
            return;
        if (action == "page" && int.TryParse(argument, NumberStyles.None, CultureInfo.InvariantCulture, out int page))
        {
            var (embed, components) = await PanelAsync(page);
            // A private panel turns its page; on a shared one each person gets their own copy at that page.
            if (component.Message.Flags?.HasFlag(MessageFlags.Ephemeral) == true)
                await component.UpdateAsync(message => { message.Embed = embed; message.Components = components; });
            else
                await RespondAsync(embed: embed, components: components, ephemeral: true);
            return;
        }
        await DeferAsync(ephemeral: true);
        string text = action switch
        {
            "play" => await PlayTextAsync(argument),
            "call" => await CallTextAsync(),
            "leave" => await LeaveTextAsync(),
            _ => "?"
        };
        await FollowupAsync(text, ephemeral: true);
    }

    private async Task<string> PlayTextAsync(string sound)
    {
        var sounds = await SoundsAsync();
        var picked = Guid.TryParseExact(sound, "N", out var id) || Guid.TryParse(sound, out id)
            ? sounds.FirstOrDefault(item => item.Id == id)
            : sounds.FirstOrDefault(item => string.Equals(item.Name, sound.Trim(), StringComparison.OrdinalIgnoreCase));
        if (picked is null)
            return Text("Soundpad_Err_NoSound");
        var played = await sender.Send(new PlaySoundCommand(Context.Guild.Id, Context.User.Id, picked.Id, IsAdmin));
        return played.IsSuccess
            ? Text("Soundpad_QueuedName", picked.Name) + (picked.Price > 0 ? " " + Text("Soundpad_BalanceNow", played.Value.ToString("N0", Culture)) : "")
            : Message(played.Error.Description);
    }

    private async Task<string> CallTextAsync()
    {
        var called = await sender.Send(new CallSoundpadBotCommand(Context.Guild.Id, Context.User.Id, IsAdmin));
        return called.IsSuccess ? Text("Soundpad_Joined", called.Value) : Message(called.Error.Description);
    }

    private async Task<string> LeaveTextAsync()
    {
        var left = await sender.Send(new SendSoundpadBotAwayCommand(Context.Guild.Id, Context.User.Id, IsAdmin));
        return left.IsSuccess ? Text("Soundpad_Left") : Message(left.Error.Description);
    }

    private async Task<IReadOnlyList<Sound>> SoundsAsync() =>
        (await sender.Send(new GetSoundpadQuery(Context.Guild.Id, Context.User.Id))).Value.Sounds;

    /// <summary>The panel: where the bot is, the sounds of one page as buttons, and call / leave / page buttons.</summary>
    private async Task<(Embed Embed, MessageComponent Components)> PanelAsync(int page)
    {
        var data = (await sender.Send(new GetSoundpadQuery(Context.Guild.Id, Context.User.Id))).Value;
        int pages = Math.Max(1, (data.Sounds.Count + PageSize - 1) / PageSize);
        page = Math.Clamp(page, 0, pages - 1);
        var voice = data.Voice;
        string status = !data.Settings.Enabled ? Text("Soundpad_Off")
            : voice.ChannelId is null ? Text("Soundpad_BotAway")
            : Text("Soundpad_BotIn", voice.ChannelName ?? "?") + (voice.Playing?.Name is { } playing ? " · " + Text("Soundpad_Playing", playing) : "");
        var embed = new EmbedBuilder()
            .WithTitle(Text("Soundpad_Title"))
            .WithColor(voice.ChannelId is null ? new Color(0x9aa1c4) : new Color(0x72ddb4))
            .WithDescription(status + "\n" + (data.Sounds.Count == 0 ? Text("Soundpad_NoSounds") : Text("Soundpad_PanelHelp")))
            .WithFooter(pages > 1 ? Text("Soundpad_PanelPage", page + 1, pages) : Text("Soundpad_Lead"))
            .Build();

        var builder = new ComponentBuilder();
        var shown = data.Sounds.Skip(page * PageSize).Take(PageSize).ToArray();
        for (int i = 0; i < shown.Length; i++)
        {
            var sound = shown[i];
            string price = sound.Price == 0 ? "" : $" · {sound.Price.ToString("N0", Culture)}";
            string label = sound.Name.Length + price.Length > 80 ? sound.Name[..(80 - price.Length - 1)] + "…" + price : sound.Name + price;
            builder.WithButton(label, $"sp:play:{sound.Id:N}", ButtonStyle.Secondary, SoundEmoji.Parse(sound.Emoji), row: i / 5,
                disabled: !data.Settings.Enabled);
        }
        int last = 4;
        builder.WithButton(Text("Soundpad_Call"), "sp:call:0", ButtonStyle.Success, row: last, disabled: !data.Settings.Enabled);
        builder.WithButton(Text("Soundpad_SendAway"), "sp:leave:0", ButtonStyle.Danger, row: last, disabled: voice.ChannelId is null);
        if (pages > 1)
        {
            builder.WithButton("‹", $"sp:page:{page - 1}", ButtonStyle.Primary, row: last, disabled: page == 0);
            builder.WithButton("›", $"sp:page:{page + 1}", ButtonStyle.Primary, row: last, disabled: page >= pages - 1);
        }
        return (embed, builder.Build());
    }

    private CultureInfo Culture => CultureInfo.GetCultureInfo(Language is "uk" or "ru" ? Language : "en");
    private string Text(string key, params object[] values) => NotificationText.Get(Language, key, values);
    private string Message(string error) => NotificationText.Get(Language, NotificationText.KeyFor(error));
}

/// <summary>Sound names for <c>/soundpad play</c>.</summary>
public sealed class SoundAutocomplete : AutocompleteHandler
{
    public override async Task<AutocompletionResult> GenerateSuggestionsAsync(IInteractionContext context,
        IAutocompleteInteraction autocompleteInteraction, IParameterInfo parameter, IServiceProvider services)
    {
        if (context.Guild is null)
            return AutocompletionResult.FromSuccess([]);
        string search = (autocompleteInteraction.Data.Current.Value as string)?.Trim() ?? "";
        var data = (await services.GetRequiredService<ISender>().Send(new GetSoundpadQuery(context.Guild.Id, context.User.Id))).Value;
        return AutocompletionResult.FromSuccess(data.Sounds
            .Where(sound => search.Length == 0 || sound.Name.Contains(search, StringComparison.CurrentCultureIgnoreCase))
            .Take(25)
            .Select(sound => new AutocompleteResult(sound.Price == 0 ? sound.Name : $"{sound.Name} ({sound.Price})", sound.Id.ToString("N"))));
    }
}
