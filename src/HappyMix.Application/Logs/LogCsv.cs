using System.Globalization;
using System.Text;
using HappyMix.Application.Abstractions.Logs;

namespace HappyMix.Application.Logs;

/// <summary>Log entries as a CSV file (up to 5,000), for sharing a problem report.</summary>
public static class LogCsv
{
    private const int Page = 500, Pages = 10;

    /// <param name="filter">Its <see cref="LogFilter.Before"/> and <see cref="LogFilter.Limit"/> are set here.</param>
    public static async Task<byte[]> WriteAsync(ILogStore logs, LogFilter filter, CancellationToken cancellationToken)
    {
        var csv = new StringBuilder("time_utc,level,area,server,user,message,exception\n");
        long? before = null;
        for (int page = 0; page < Pages; page++)
        {
            var entries = await logs.ReadAsync(filter with { Before = before, After = null, Limit = Page }, cancellationToken);
            foreach (var entry in entries)
                csv.Append(CultureInfo.InvariantCulture, $"{entry.At.UtcDateTime:yyyy-MM-dd HH:mm:ss},{entry.Level},{entry.Area},{entry.GuildId},{entry.UserId},")
                    .Append(Field(entry.Message)).Append(',').Append(Field(entry.Exception ?? "")).Append('\n');
            if (entries.Count < Page)
                break;
            before = entries[^1].Id;
        }
        return Encoding.UTF8.GetBytes(csv.ToString());
    }

    /// <summary>A quoted field; a leading = + - @ is neutralised so spreadsheets don't run it as a formula.</summary>
    internal static string Field(string value)
    {
        if (value.Length > 0 && value[0] is '=' or '+' or '-' or '@')
            value = "'" + value;
        return "\"" + value.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"";
    }
}
