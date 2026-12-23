using System.Buffers.Binary;
using System.Net;
using System.Text.RegularExpressions;
using HappyMix.Application.Abstractions.Inventory;

namespace HappyMix.Infrastructure.Steam;

/// <summary>Reads what is attached to a CS2 item from its Steam description and "Item Certificate" property.</summary>
internal static partial class ItemInspection
{
    /// <summary>
    /// The stickers, patches and charms pictured in <paramref name="html"/>. How scratched each sticker is comes from the
    /// certificate, which lists them in the same order; without a readable one they count as not scratched.
    /// </summary>
    public static IReadOnlyList<ItemExtra> Extras(string html, string? certificate)
    {
        var found = Attached().Matches(html).Select(match => new ItemExtra(Enum.Parse<ExtraKind>(match.Groups[2].Value),
            $"{match.Groups[2].Value} | {WebUtility.HtmlDecode(match.Groups[3].Value)}", 0, Picture(match.Groups[1].Value))).ToArray();
        if (found.Length == 0 || certificate is null)
            return found;
        var scraped = StickerWear(certificate);
        var stickers = Enumerable.Range(0, found.Length).Where(index => found[index].Kind != ExtraKind.Charm).ToArray();
        if (scraped.Count == stickers.Length)
            for (int index = 0; index < stickers.Length; index++)
                found[stickers[index]] = found[stickers[index]] with { Scraped = scraped[index] };
        return found;
    }

    private static string? Picture(string address) => Uri.TryCreate(address, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps
        && uri.Host.EndsWith(".steamstatic.com", StringComparison.Ordinal) ? address : null;

    /// <summary>
    /// Wear of each sticker, 0 (new) to 1. The certificate is the game's item message in hex: its first byte is mixed into
    /// all of them, and four bytes of checksum follow. Field 12 is a sticker, and field 3 in it the wear.
    /// </summary>
    internal static IReadOnlyList<double> StickerWear(string certificate)
    {
        try
        {
            byte[] bytes = Convert.FromHexString(certificate);
            if (bytes.Length < 6)
                return [];
            byte key = bytes[0];
            for (int index = 0; index < bytes.Length; index++)
                bytes[index] ^= key;
            return Fields(bytes.AsMemory(1, bytes.Length - 5)).Where(field => field.Number == 12)
                .Select(field => Fields(field.Bytes).Where(part => part is { Number: 3, Bytes.Length: 4 })
                    .Select(part => Math.Clamp((double)BinaryPrimitives.ReadSingleLittleEndian(part.Bytes.Span), 0, 1)).FirstOrDefault()).ToArray();
        }
        catch (Exception error) when (error is FormatException or ArgumentException or IndexOutOfRangeException)
        {
            return [];
        }
    }

    /// <summary>The fields of a protobuf message; numbers come without their bytes.</summary>
    private static List<(int Number, ReadOnlyMemory<byte> Bytes)> Fields(ReadOnlyMemory<byte> message)
    {
        var fields = new List<(int, ReadOnlyMemory<byte>)>();
        int at = 0;
        ulong Number()
        {
            ulong value = 0;
            for (int shift = 0; shift < 64; shift += 7)
            {
                byte part = message.Span[at++];
                value |= (ulong)(part & 0x7f) << shift;
                if (part < 0x80)
                    return value;
            }
            throw new FormatException();
        }
        while (at < message.Length)
        {
            ulong tag = Number();
            int length = (tag & 7) switch { 0 => 0, 1 => 8, 5 => 4, 2 => checked((int)Math.Min(Number(), int.MaxValue)), _ => throw new FormatException() };
            if ((tag & 7) == 0)
                Number();
            fields.Add(((int)(tag >> 3), message.Slice(at, length)));
            at += length;
        }
        return fields;
    }

    [GeneratedRegex("""<img[^>]*?src="([^"]+)"[^>]*?title="(Sticker|Patch|Charm): ([^"]+)["]""", RegexOptions.CultureInvariant)]
    private static partial Regex Attached();
}
