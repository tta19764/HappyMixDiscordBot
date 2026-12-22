using HappyMix.Application.Abstractions.Groups;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api;

/// <summary>Pictures sent as a request's body and shown back.</summary>
internal static class Pictures
{
    public const int MaxBytes = 2 * 1024 * 1024;

    /// <summary>Pictures of whole maps have small writing on them.</summary>
    public const int MaxMapBytes = 4 * 1024 * 1024;

    /// <summary>The body as a picture; null when it isn't PNG, JPEG or WebP.</summary>
    public static async Task<GroupImage?> ReadAsync(HttpRequest request, DateTimeOffset now, CancellationToken cancellationToken)
    {
        using var buffer = new MemoryStream();
        await request.Body.CopyToAsync(buffer, cancellationToken);
        byte[] data = buffer.ToArray();
        return TypeOf(data) is { } type ? new GroupImage(type, data, now) : null;
    }

    /// <summary>The address on the site changes with the picture, so browsers can keep it long.</summary>
    public static FileContentResult Show(HttpResponse response, GroupImage picture)
    {
        response.OnStarting(() =>
        {
            response.Headers.CacheControl = "private, max-age=31536000, immutable";
            return Task.CompletedTask;
        });
        return new FileContentResult(picture.Data, picture.ContentType);
    }

    private static string? TypeOf(ReadOnlySpan<byte> data) =>
        data.StartsWith(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }) ? "image/png"
        : data.StartsWith(new byte[] { 0xFF, 0xD8, 0xFF }) ? "image/jpeg"
        : data.Length > 12 && data[..4].SequenceEqual("RIFF"u8) && data[8..12].SequenceEqual("WEBP"u8) ? "image/webp" : null;
}
