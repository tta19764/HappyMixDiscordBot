using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Domain.Abstractions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Api.Controllers;

/// <summary>Shared by the API controllers: signed-in only, the API's rules, ProblemDetails errors.</summary>
[ApiController]
[Authorize]
[ApiRules]
[Produces("application/json")]
[ProducesResponseType(StatusCodes.Status200OK)]
[ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
[ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
[ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
public abstract class ApiController : ControllerBase
{
    /// <summary>The signed-in person in the addressed server; set by <see cref="ServerMemberAttribute"/>.</summary>
    private protected DashboardMember Member => (DashboardMember)HttpContext.Items[typeof(DashboardMember)]!;

    private protected ulong UserId => SiteUser.Id(User) ?? throw new InvalidOperationException("The sign-in has no Discord id.");

    private protected IApiHost Host => HttpContext.RequestServices.GetRequiredService<IApiHost>();

    /// <summary>The value, or a 422 with the reason in the reader's language.</summary>
    private protected ActionResult<T> Answer<T>(Result<T> result) => result.IsSuccess ? Ok(result.Value) : Refused(result.Error);

    private protected ActionResult<TOut> Answer<TIn, TOut>(Result<TIn> result, Func<TIn, TOut> map) => result.IsSuccess ? Ok(map(result.Value)) : Refused(result.Error);

    private protected ObjectResult Refused(ErrorDescriptor error) =>
        ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status422UnprocessableEntity, error.Code, Host.Translate(error.Description, [.. error.Arguments]));
}
