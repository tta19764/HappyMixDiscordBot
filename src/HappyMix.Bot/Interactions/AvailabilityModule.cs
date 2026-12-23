using System.Globalization;
using System.Text.RegularExpressions;
using Discord;
using Discord.Interactions;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Guilds;
using MediatR;

namespace HappyMix.Bot.Interactions;

/// <summary>Manages the calling member's one-off availability in this server.</summary>
[Group("availability", "Manage your gaming availability.")]
[RequireContext(ContextType.Guild)]
public sealed partial class AvailabilityModule(ISender sender, IServiceProvider services) : InteractionModuleBase<SocketInteractionContext>
{
    [SlashCommand("remove", "Remove one of your upcoming windows.")]
    public async Task RemoveAsync([Autocomplete<AvailabilityWindowAutocomplete>, Summary(description: "The window to remove.")] string window)
    {
        bool removed = Guid.TryParse(window, out var key) && (await sender.Send(new RemoveAvailabilityCommand(Context.Guild.Id, Context.User.Id, key))).IsSuccess;
        await RespondAsync(removed ? "Window removed." : "Pick one of your windows from the list.", ephemeral: true);
    }

    [SlashCommand("list", "Show your upcoming one-off windows.")]
    public async Task ListAsync([MinValue(1)] int page = 1)
    {
        const int pageSize = 8;
        var upcoming = (await sender.Send(new GetUpcomingAvailabilityQuery(Context.Guild.Id, Context.User.Id))).Value;
        int pages = (upcoming.Length + pageSize - 1) / pageSize;
        if (page > pages)
        {
            await RespondAsync(pages == 0 ? "No upcoming windows. Add one with /availability set today, or for any date on the dashboard. Weekly hours are in /availability timetable." : $"Choose a page from 1 to {pages}.", ephemeral: true);
            return;
        }

        var lines = upcoming.Skip((page - 1) * pageSize).Take(pageSize).Select(Format);
        await RespondAsync($"Upcoming availability ({page}/{pages})\n{string.Join("\n", lines)}", ephemeral: true);
    }

    internal static bool TryParse(string input, out DateTimeOffset value)
    {
        value = default;
        return Regex.IsMatch(input, @"[+-][0-9]{2}:[0-9]{2}$") &&
            DateTimeOffset.TryParseExact(input, "yyyy-MM-dd HH:mm zzz", CultureInfo.InvariantCulture,
                DateTimeStyles.None, out value);
    }

    private static string Format(AvailabilityWindow window) =>
        $"<t:{window.Start.ToUnixTimeSeconds()}:f> to <t:{window.End.ToUnixTimeSeconds()}:f> · {(window.Tentative ? "Tentative" : "Definite")}";
}
