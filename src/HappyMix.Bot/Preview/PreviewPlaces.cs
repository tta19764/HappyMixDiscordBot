using System.Net;
using System.Text;

namespace HappyMix.Bot.Preview;

/// <summary>
/// OpenStreetMap's search and Google's short links for the preview: every search finds the same two places, except one
/// with "nothing" in it, and every short link leads to one place. Every other request passes through.
/// </summary>
internal sealed class PreviewPlaces : DelegatingHandler
{
    private const string Found = """
        [{"name":"Derzhprom","display_name":"Derzhprom, Freedom Square, Kharkiv, Ukraine","lat":"50.0066","lon":"36.2273"},
         {"name":"Freedom Square","display_name":"Freedom Square, Kharkiv, Ukraine","lat":"50.0050","lon":"36.2300"}]
        """;

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        switch (request.RequestUri?.Host)
        {
            case "nominatim.openstreetmap.org":
                string answer = request.RequestUri.Query.Contains("nothing", StringComparison.OrdinalIgnoreCase) ? "[]" : Found;
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(answer, Encoding.UTF8, "application/json") });
            case "maps.app.goo.gl":
                var response = new HttpResponseMessage(HttpStatusCode.Found);
                response.Headers.Location = new Uri("https://www.google.com/maps/place/Kharkiv+Zoo/@50.001,36.22,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d50.0029!4d36.2262");
                return Task.FromResult(response);
            default:
                return base.SendAsync(request, cancellationToken);
        }
    }
}
