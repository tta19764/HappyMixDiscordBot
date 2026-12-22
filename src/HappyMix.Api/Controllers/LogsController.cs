using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Logs;
using HappyMix.Application.Logs;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;

namespace HappyMix.Api.Controllers;

public enum LogPeriod { Hour, Day, Week, All }

/// <param name="Level">The lowest level to show.</param>
/// <param name="BotWide">Also entries that belong to no server; only for the bot's owners.</param>
public sealed record LogChoice(LogSeverity Level = LogSeverity.Information, [StringLength(20)] string? Area = null, [StringLength(100)] string? Text = null,
    LogPeriod Period = LogPeriod.Day, bool BotWide = false);

/// <param name="Details">Extra values of the entry as JSON.</param>
public sealed record LogLine(long Id, DateTimeOffset At, LogSeverity Level, string Area, string Source, string Message, string? Error, ulong? UserId, bool BotWide, string? Details);

/// <param name="CanSeeBotWide">The reader may also ask for entries that belong to no server.</param>
public sealed record LogLines(IReadOnlyList<LogLine> Lines, bool HasMore, bool CanSeeBotWide);

/// <summary>What HappyMix did on the server, for its administrators.</summary>
[Route("api/v1/servers/{guildId}/logs")]
[ServerMember(Administrator = true)]
public sealed class LogsController(ILogStore logs, IClock clock, IConfiguration configuration) : ApiController
{
    private const int PageSize = 100;

    /// <summary>Entries, newest first.</summary>
    /// <param name="guildId">The server.</param>
    /// <param name="choice">Which entries.</param>
    /// <param name="before">Only entries older than this one.</param>
    /// <param name="after">Only entries newer than this one.</param>
    /// <param name="cancellationToken">Stops the read.</param>
    [HttpGet(Name = "getLogs")]
    public async Task<ActionResult<LogLines>> Get(ulong guildId, [FromQuery] LogChoice choice, long? before, long? after, CancellationToken cancellationToken)
    {
        var entries = await logs.ReadAsync(Filter(guildId, choice) with { Before = before, After = after, Limit = PageSize + 1 }, cancellationToken);
        return new LogLines(entries.Take(PageSize).Select(entry => new LogLine(entry.Id, entry.At, entry.Level, entry.Area, entry.Category, entry.Message, entry.Exception,
            entry.UserId, entry.GuildId is null, entry.Properties)).ToArray(), entries.Count > PageSize, IsOwner);
    }

    /// <summary>The same entries as a CSV file, up to 5,000.</summary>
    [HttpGet("file", Name = "getLogFile")]
    [Produces("text/csv")]
    public async Task<FileContentResult> Export(ulong guildId, [FromQuery] LogChoice choice, CancellationToken cancellationToken) =>
        File(await LogCsv.WriteAsync(logs, Filter(guildId, choice), cancellationToken), "text/csv",
            string.Create(CultureInfo.InvariantCulture, $"happymix-logs-{guildId}-{clock.UtcNow:yyyyMMdd-HHmm}.csv"));

    private bool IsOwner => NewSiteAccess.IsOwner(User, configuration);

    private LogFilter Filter(ulong guildId, LogChoice choice) => new(guildId, choice.BotWide && IsOwner, choice.Level, string.IsNullOrWhiteSpace(choice.Area) ? null : choice.Area,
        string.IsNullOrWhiteSpace(choice.Text) ? null : choice.Text.Trim(), choice.Period switch
        {
            LogPeriod.Hour => clock.UtcNow.AddHours(-1), LogPeriod.Day => clock.UtcNow.AddDays(-1), LogPeriod.Week => clock.UtcNow.AddDays(-7), _ => null
        });
}
