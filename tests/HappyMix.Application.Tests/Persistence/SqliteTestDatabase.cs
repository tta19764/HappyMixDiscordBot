using HappyMix.Infrastructure;
using HappyMix.Infrastructure.Persistence;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Persistence;

/// <summary>Owns a real temporary SQLite file and independently restartable service providers.</summary>
internal sealed class SqliteTestDatabase : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "HappyMix-tests", Guid.NewGuid().ToString("N"));
    private readonly List<ServiceProvider> _providers = [];
    private readonly HashSet<string> _connections = [];

    public ServiceProvider Services { get; private set; } = null!;
    public string DatabasePath => Path.Combine(_directory, "nested", "history.db");

    public static async Task<SqliteTestDatabase> CreateAsync(bool replay = false)
    {
        var database = new SqliteTestDatabase();
        try
        {
            database.Services = await database.OpenAsync(replay);
            return database;
        }
        catch
        {
            database.Dispose();
            throw;
        }
    }

    public async Task<ServiceProvider> OpenAsync(bool replay = false, string channel = "123",
        IEnumerable<KeyValuePair<string, string?>>? overrides = null)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Storage:DatabasePath"] = DatabasePath,
            ["Storage:ReplayExistingResultsOnFirstRun"] = replay.ToString(),
            ["Discord:AnnouncementChannelId"] = channel
        }).AddInMemoryCollection(overrides).Build();
        var services = new ServiceCollection();
        services.AddInfrastructure(configuration);
        var provider = services.BuildServiceProvider();
        _providers.Add(provider);
        _connections.Add(ConnectionOf(provider));
        await provider.InitializeDatabaseAsync();
        return provider;
    }

    /// <summary>How this application opens its database; <see cref="CloseFiles"/> takes it once the application is gone.</summary>
    public static string ConnectionOf(IServiceProvider services)
    {
        using var db = services.GetRequiredService<IDbContextFactory<HappyMixDbContext>>().CreateDbContext();
        return db.Database.GetConnectionString()!;
    }

    /// <summary>
    /// Connections stay open for the next question, and Windows deletes no file that is open. Only this database's are closed: closing all of them would
    /// take one away from a test that runs beside this one.
    /// </summary>
    public static void CloseFiles(string connection)
    {
        using var own = new SqliteConnection(connection);
        SqliteConnection.ClearPool(own);
    }

    public void Dispose()
    {
        foreach (var provider in _providers)
        {
            provider.Dispose();
        }

        foreach (string connection in _connections)
        {
            CloseFiles(connection);
        }

        // Only this fixture's verified, unique temporary directory is ever removed.
        if (Directory.Exists(_directory))
        {
            Directory.Delete(_directory, recursive: true);
        }
    }
}
