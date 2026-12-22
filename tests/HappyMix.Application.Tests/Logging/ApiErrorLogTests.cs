using HappyMix.Api;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace HappyMix.Application.Tests.Logging;

public sealed class ApiErrorLogTests
{
    /// <summary>Keeps the servers that errors were logged for.</summary>
    private sealed class Errors : ILoggerProvider, ILogger, ISupportExternalScope
    {
        private IExternalScopeProvider scopes = new LoggerExternalScopeProvider();
        public List<object?> Servers { get; } = [];
        public ILogger CreateLogger(string categoryName) => this;
        public void SetScopeProvider(IExternalScopeProvider scopeProvider) => scopes = scopeProvider;
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => scopes.Push(state);
        public bool IsEnabled(LogLevel logLevel) => logLevel >= LogLevel.Error;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (!IsEnabled(logLevel))
                return;
            object? server = null;
            scopes.ForEachScope((scope, _) => server = scope is Dictionary<string, object> values && values.TryGetValue("GuildId", out object? id) ? id : server, (object?)null);
            Servers.Add(server);
        }
        public void Dispose() { }
    }

    [Theory]
    [InlineData("/api/v1/servers/42/me/activity", 42UL)]
    [InlineData("/api/v1/session", null)]
    public async Task AnUnexpectedErrorIsLoggedForTheServerItWasAbout(string path, ulong? server)
    {
        using var errors = new Errors();
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Logging.ClearProviders().AddProvider(errors);
        builder.Services.AddProblemDetails();
        await using var app = builder.Build();
        app.UseHappyMixApiErrors();
        app.Run(_ => throw new InvalidOperationException("broken"));
        await app.StartAsync();
        using var answer = await app.GetTestClient().GetAsync(path);
        Assert.Equal(StatusCodes.Status500InternalServerError, (int)answer.StatusCode);
        Assert.Equal(server, Assert.Single(errors.Servers));
    }
}
