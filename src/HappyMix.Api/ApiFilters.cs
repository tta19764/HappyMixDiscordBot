using HappyMix.Application.Abstractions.Dashboard;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.Formatters;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Api;

/// <summary>
/// Applied to every API controller: hides the API while the new site is off or not open to this person, asks for the
/// antiforgery header on writes, and reads and writes <see cref="ApiJson"/> without touching the old pages' JSON.
/// </summary>
[AttributeUsage(AttributeTargets.Class)]
internal sealed class ApiRulesAttribute : Attribute, IAsyncAuthorizationFilter, IResultFilter
{
    public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
    {
        var http = context.HttpContext;
        // Signed-out callers are answered 401 by [Authorize].
        if (context.Result is not null || http.User.Identity?.IsAuthenticated != true)
            return;
        var configuration = http.RequestServices.GetRequiredService<IConfiguration>();
        if (!NewSiteAccess.Allows(http.User, configuration))
        {
            context.Result = Problem(http, StatusCodes.Status404NotFound, "new-site-closed");
            return;
        }
        if (HttpMethods.IsGet(http.Request.Method) || HttpMethods.IsHead(http.Request.Method))
            return;
        if (!await http.RequestServices.GetRequiredService<IAntiforgery>().IsRequestValidAsync(http))
            context.Result = Problem(http, StatusCodes.Status400BadRequest, "antiforgery");
    }

    public void OnResultExecuting(ResultExecutingContext context)
    {
        context.HttpContext.Response.Headers.CacheControl = "no-store";
        if (context.Result is ObjectResult result)
        {
            result.Formatters.Clear();
            result.Formatters.Add(new SystemTextJsonOutputFormatter(ApiJson.Options));
        }
    }

    public void OnResultExecuted(ResultExecutedContext context) { }

    internal static ObjectResult Problem(HttpContext http, int status, string code, string? detail = null)
    {
        var problem = http.RequestServices.GetRequiredService<ProblemDetailsFactory>().CreateProblemDetails(http, status, detail: detail);
        problem.Extensions["code"] = code;
        return new ObjectResult(problem) { StatusCode = status };
    }
}

/// <summary>Only the bot's owners get in. Used together with <see cref="ServerMemberAttribute"/>.</summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
internal sealed class BotOwnerAttribute : Attribute, IAsyncActionFilter, IOrderedFilter
{
    /// <summary>After the membership check, which is what outsiders should hear about.</summary>
    public int Order => 1;

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var http = context.HttpContext;
        if (NewSiteAccess.IsOwner(http.User, http.RequestServices.GetRequiredService<IConfiguration>()))
            await next();
        else
            context.Result = ApiRulesAttribute.Problem(http, StatusCodes.Status403Forbidden, "not-the-bots-owner");
    }
}

/// <summary>
/// Loads the signed-in person's membership of the <c>guildId</c> in the address before the action runs, and answers 403
/// when they (or HappyMix) aren't in that server. Writes ask Discord again instead of using a recent answer.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
internal sealed class ServerMemberAttribute : Attribute, IAsyncActionFilter
{
    /// <summary>Also require the Administrator permission.</summary>
    public bool Administrator { get; init; }

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var http = context.HttpContext;
        bool write = !HttpMethods.IsGet(http.Request.Method);
        var member = NewSiteAccess.UserId(http.User) is { } userId && context.ActionArguments.TryGetValue("guildId", out object? value) && value is ulong guildId
            ? await http.RequestServices.GetRequiredService<IDashboardDiscord>().FindMemberAsync(guildId, userId, write, http.RequestAborted) : null;
        if (member is null)
            context.Result = ApiRulesAttribute.Problem(http, StatusCodes.Status403Forbidden, "not-a-member");
        else if (Administrator && !member.Administrator)
            context.Result = ApiRulesAttribute.Problem(http, StatusCodes.Status403Forbidden, "not-an-administrator");
        else
        {
            http.Items[typeof(DashboardMember)] = member;
            await next();
        }
    }
}
