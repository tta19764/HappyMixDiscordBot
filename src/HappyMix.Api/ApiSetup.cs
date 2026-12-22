using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ApplicationParts;
using Microsoft.AspNetCore.Mvc.Formatters;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.OpenApi;

namespace HappyMix.Api;

/// <summary>Adds the JSON API to the host that also runs the bot.</summary>
public static class ApiSetup
{
    public const string PathPrefix = "/api", DocumentName = "v1";

    public static IMvcBuilder AddHappyMixApi(this IMvcBuilder mvc)
    {
        // The host references this library, so MVC may already have found it.
        if (!mvc.PartManager.ApplicationParts.OfType<AssemblyPart>().Any(part => part.Assembly == typeof(ApiSetup).Assembly))
            mvc.AddApplicationPart(typeof(ApiSetup).Assembly);
        mvc.Services.AddProblemDetails();
        mvc.Services.AddAntiforgery();
        mvc.Services.AddMemoryCache();
        mvc.Services.AddOpenApi(DocumentName, options =>
        {
            options.ShouldInclude = description => description.RelativePath?.StartsWith("api/", StringComparison.Ordinal) == true;
            options.AddDocumentTransformer((document, _, _) =>
            {
                document.Info = new OpenApiInfo { Title = "HappyMix API", Version = "v1" };
                document.Servers = [];
                return Task.CompletedTask;
            });
            options.AddOperationTransformer((operation, _, _) =>
            {
                // Every action inherits 200; the ones that answer without a body say 204.
                if (operation.Responses?.ContainsKey("204") == true)
                    operation.Responses.Remove("200");
                // Values bound to a record would keep its property names.
                foreach (var parameter in operation.Parameters?.OfType<OpenApiParameter>().Where(item => item.In == ParameterLocation.Query && item.Name is not null) ?? [])
                    parameter.Name = JsonNamingPolicy.CamelCase.ConvertName(parameter.Name!);
                return Task.CompletedTask;
            });
            options.AddSchemaTransformer((schema, context, _) =>
            {
                // A list of ids comes without its item type.
                if (context.JsonTypeInfo.ElementType == typeof(ulong))
                    schema.Items = new OpenApiSchema { Type = JsonSchemaType.String };
                if (context.JsonTypeInfo.Type == typeof(ulong) || context.JsonTypeInfo.Type == typeof(ulong?))
                {
                    schema.Type = context.JsonTypeInfo.Type == typeof(ulong) ? JsonSchemaType.String : JsonSchemaType.String | JsonSchemaType.Null;
                    schema.Pattern = "^[0-9]+$";
                    schema.Format = null;
                    schema.Minimum = null;
                }
                // Numbers are read and written as numbers only, so the client needn't handle text.
                else if (schema.Type is { } type && type.HasFlag(JsonSchemaType.String) && (type.HasFlag(JsonSchemaType.Integer) || type.HasFlag(JsonSchemaType.Number)))
                {
                    schema.Type = type & ~JsonSchemaType.String;
                    schema.Pattern = null;
                }
                return Task.CompletedTask;
            });
        });
        mvc.Services.AddOptions<MvcOptions>().Configure<ILoggerFactory>((options, loggers) =>
            options.InputFormatters.Insert(0, new ApiInputFormatter(loggers.CreateLogger<ApiInputFormatter>())));
        // The document generator reads these options; ApiJson writes the actual answers.
        mvc.Services.ConfigureHttpJsonOptions(options => ApiJson.Apply(options.SerializerOptions));
        return mvc;
    }

    /// <summary>API calls get 401 and 403 where pages are sent to the sign-in page.</summary>
    public static void AnswerApiCallsWithStatusCodes(this CookieAuthenticationOptions options)
    {
        var login = options.Events.OnRedirectToLogin;
        var denied = options.Events.OnRedirectToAccessDenied;
        options.Events.OnRedirectToLogin = context => IsApi(context.Request) ? StatusAsync(context.Response, StatusCodes.Status401Unauthorized) : login(context);
        options.Events.OnRedirectToAccessDenied = context => IsApi(context.Request) ? StatusAsync(context.Response, StatusCodes.Status403Forbidden) : denied(context);
    }

    /// <summary>Unknown addresses and unexpected errors under /api are answered with ProblemDetails, never with a page.</summary>
    public static void UseHappyMixApiErrors(this IApplicationBuilder app) =>
        app.UseWhen(context => IsApi(context.Request), api =>
        {
            // Outside the error handler, so that what it logs says which server it was about and is on that server's Logs page.
            api.Use(async (context, next) =>
            {
                using (ServerOf(context.Request.Path) is { } server
                    ? context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("HappyMix.Api").BeginScope(new Dictionary<string, object> { ["GuildId"] = server }) : null)
                    await next(context);
            });
            api.UseExceptionHandler();
            api.UseStatusCodePages();
        });

    public static void MapHappyMixApiDocument(this IEndpointRouteBuilder endpoints) => endpoints.MapOpenApi("/api/openapi/{documentName}.json");

    internal static bool IsApi(HttpRequest request) => request.Path.StartsWithSegments(PathPrefix, StringComparison.OrdinalIgnoreCase);

    /// <summary>The server's id in /api/v1/servers/{id}/…</summary>
    internal static ulong? ServerOf(PathString path) => path.Value?.Split('/') is [_, _, _, "servers", var id, ..]
        && ulong.TryParse(id, NumberStyles.None, CultureInfo.InvariantCulture, out ulong server) ? server : null;

    private static Task StatusAsync(HttpResponse response, int status)
    {
        response.StatusCode = status;
        return Task.CompletedTask;
    }
}

/// <summary>Reads request bodies of the API with <see cref="ApiJson"/>.</summary>
internal sealed class ApiInputFormatter(ILogger<ApiInputFormatter> logger) : SystemTextJsonInputFormatter(Json(), logger)
{
    public override bool CanRead(InputFormatterContext context) => ApiSetup.IsApi(context.HttpContext.Request) && base.CanRead(context);

    private static JsonOptions Json()
    {
        var options = new JsonOptions();
        ApiJson.Apply(options.JsonSerializerOptions);
        return options;
    }
}

/// <summary>The API's JSON: camel case, enum names, and Discord ids as text because JavaScript numbers lose their last digits.</summary>
public static class ApiJson
{
    public static readonly JsonSerializerOptions Options = Create();

    public static void Apply(JsonSerializerOptions options)
    {
        options.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
        options.NumberHandling = JsonNumberHandling.Strict;
        options.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false));
        options.Converters.Add(new DiscordIdConverter());
    }

    private static JsonSerializerOptions Create()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        Apply(options);
        options.MakeReadOnly(populateMissingResolver: true);
        return options;
    }

    private sealed class DiscordIdConverter : JsonConverter<ulong>
    {
        public override ulong Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) =>
            reader.TokenType == JsonTokenType.String && ulong.TryParse(reader.GetString(), NumberStyles.None, CultureInfo.InvariantCulture, out ulong id)
                ? id : throw new JsonException("Send ids as text.");

        public override void Write(Utf8JsonWriter writer, ulong value, JsonSerializerOptions options) =>
            writer.WriteStringValue(value.ToString(CultureInfo.InvariantCulture));
    }
}
