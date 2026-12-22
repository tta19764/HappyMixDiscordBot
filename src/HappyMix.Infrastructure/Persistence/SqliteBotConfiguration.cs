using HappyMix.Application.Abstractions.Settings;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>
/// The values saved on the dashboard as one more source of the bot's configuration, read last so they win. Everything that
/// reads the configuration sees a change at once. It is empty until the database is ready.
/// </summary>
internal sealed class SavedConfiguration : ConfigurationProvider, IConfigurationSource
{
    public IConfigurationProvider Build(IConfigurationBuilder builder) => this;

    public void Replace(IEnumerable<KeyValuePair<string, string?>> values)
    {
        Data = new Dictionary<string, string?>(values, StringComparer.OrdinalIgnoreCase);
        OnReload();
    }
}

/// <summary>BotSettings: configuration path to its value.</summary>
internal sealed class SqliteBotConfiguration(SavedConfiguration saved, IConfiguration configuration, IDbContextFactory<HappyMixDbContext> factory) : IBotConfiguration
{
    public string? Read(string path) => configuration[path];

    public string? ReadUsual(string path)
    {
        foreach (var provider in ((IConfigurationRoot)configuration).Providers.Reverse())
            if (provider != saved && provider.TryGet(path, out string? value))
                return value;
        return null;
    }

    public async Task SaveAsync(IReadOnlyDictionary<string, string?> changes, CancellationToken cancellationToken = default)
    {
        await using (var db = await factory.CreateDbContextAsync(cancellationToken))
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            foreach (var (path, value) in changes)
            {
                if (value is null)
                    await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM BotSettings WHERE Path = {path}", cancellationToken);
                else
                    await db.Database.ExecuteSqlInterpolatedAsync($"INSERT OR REPLACE INTO BotSettings (Path, Value) VALUES ({path}, {value})", cancellationToken);
            }
            await transaction.CommitAsync(cancellationToken);
        }
        await LoadAsync(cancellationToken);
    }

    public async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<Row>($"SELECT Path, Value FROM BotSettings").ToListAsync(cancellationToken);
        saved.Replace(rows.Select(row => new KeyValuePair<string, string?>(row.Path, row.Value)));
    }

    private sealed record Row(string Path, string Value);
}
