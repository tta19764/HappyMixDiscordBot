using System.Buffers.Binary;
using System.IO.Compression;
using HappyMix.Application.Abstractions.Utility;

namespace HappyMix.Bot.Preview;

internal sealed partial class PreviewSeeder
{
    /// <summary>Lineups on Mirage with a drawn picture of the map. Their videos are made up, so the player shows nothing.</summary>
    private async Task SeedLineupsAsync(ulong[] people, DateTimeOffset now, CancellationToken cancellationToken)
    {
        const string map = "mirage";
        var store = services.GetRequiredService<IUtilityStore>();
        if ((await store.ListAsync(Guild, cancellationToken)).Count > 0)
            return;
        (string Name, string? Uk, string? Ru, double X, double Y, double W, double H, byte Shade)[] places =
        [
            ("A Site", "Плент A", "Плент A", 0.46, 0.68, 0.17, 0.17, 150), ("A Ramp", "Рампа", "Рампа", 0.66, 0.66, 0.16, 0.09, 120),
            ("Palace", "Палац", "Дворец", 0.62, 0.84, 0.22, 0.08, 105), ("Jungle", "Джунглі", "Джунгли", 0.32, 0.55, 0.12, 0.11, 125),
            ("Connector", "Конектор", "Коннектор", 0.43, 0.47, 0.07, 0.17, 110), ("Window", "Вікно", "Окно", 0.29, 0.4, 0.09, 0.1, 140),
            ("Mid", "Мід", "Мид", 0.4, 0.38, 0.28, 0.08, 130), ("Top Mid", "Топ-мід", "Топ-мид", 0.7, 0.36, 0.12, 0.13, 118),
            ("B Apartments", "Апартаменти", "Апартаменты", 0.3, 0.12, 0.42, 0.09, 115), ("B Site", "Плент B", "Плент B", 0.1, 0.16, 0.17, 0.17, 150),
            ("CT Spawn", "Спавн CT", "Спавн CT", 0.12, 0.66, 0.16, 0.16, 100)
        ];
        await store.SetMapImageAsync(Guild, map, "image/png", MapPicture([.. places.Select(place => (place.X, place.Y, place.W, place.H, place.Shade))]), cancellationToken);
        foreach (var (name, uk, ru, x, y, w, h, _) in places)
            await store.SavePositionAsync(Guild, new UtilityPosition(map, name, uk, ru, PositionArea.Rect(x, y, w, h)), null, people[0], cancellationToken);
        (string Map, UtilitySide? Side, UtilityKind? Kind, string? Landing, string? From, int Person)[] made =
        [
            (map, UtilitySide.T, UtilityKind.Smoke, "Window", "Top Mid", 0), (map, UtilitySide.T, UtilityKind.Smoke, "Jungle", "A Ramp", 1), (map, UtilitySide.T, UtilityKind.Smoke, "Connector", "A Ramp", 1),
            (map, UtilitySide.T, UtilityKind.Molotov, "A Site", "Palace", 2), (map, UtilitySide.T, UtilityKind.Flash, "A Site", "A Ramp", 0), (map, UtilitySide.CT, UtilityKind.Smoke, "A Ramp", "CT Spawn", 3),
            (map, UtilitySide.CT, UtilityKind.Molotov, "B Apartments", "B Site", 2), (map, UtilitySide.CT, UtilityKind.Flash, "Mid", "Window", 1), (map, UtilitySide.T, UtilityKind.Smoke, "Market", "B Apartments", 3),
            ("inferno", UtilitySide.T, UtilityKind.Smoke, "Coffins", "Banana", 0), ("inferno", UtilitySide.T, UtilityKind.Molotov, "Dark", null, 1),
            (map, null, null, null, null, 1), ("nuke", null, null, null, null, 2)
        ];
        foreach (var (index, (place, side, kind, landing, from, person)) in made.Index())
        {
            string video = (7_000_000_000_000_000_000 + index).ToString(System.Globalization.CultureInfo.InvariantCulture);
            await store.AddAsync(new UtilityClip(Guid.NewGuid(), Guild, ClipProvider.TikTok, video, $"https://www.tiktok.com/@preview/video/{video}", place, side, kind, landing, from,
                null, null, people[person], now.AddDays(-index)), cancellationToken);
        }
    }

    /// <summary>A gray 512 × 512 PNG with a lighter rectangle for each place.</summary>
    private static byte[] MapPicture((double X, double Y, double W, double H, byte Shade)[] places)
    {
        const int size = 512;
        byte[] rows = new byte[size * (size + 1)];
        for (int y = 0; y < size; y++)
            for (int x = 0; x < size; x++)
            {
                double across = (double)x / size, down = (double)y / size;
                rows[y * (size + 1) + 1 + x] = places.Where(place => across >= place.X && across < place.X + place.W && down >= place.Y && down < place.Y + place.H)
                    .Select(place => place.Shade).DefaultIfEmpty((byte)38).Max();
            }
        using var packed = new MemoryStream();
        using (var zlib = new ZLibStream(packed, CompressionLevel.Optimal, leaveOpen: true))
            zlib.Write(rows);
        byte[] header = new byte[13];
        BinaryPrimitives.WriteInt32BigEndian(header, size);
        BinaryPrimitives.WriteInt32BigEndian(header.AsSpan(4), size);
        header[8] = 8; // bits for each dot; the rest stays 0: gray, no interlacing
        return [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, .. Chunk("IHDR"u8, header), .. Chunk("IDAT"u8, packed.ToArray()), .. Chunk("IEND"u8, [])];

        static byte[] Chunk(ReadOnlySpan<byte> type, byte[] data)
        {
            byte[] chunk = new byte[data.Length + 12];
            BinaryPrimitives.WriteInt32BigEndian(chunk, data.Length);
            type.CopyTo(chunk.AsSpan(4));
            data.CopyTo(chunk, 8);
            BinaryPrimitives.WriteUInt32BigEndian(chunk.AsSpan(data.Length + 8), Crc(chunk.AsSpan(4, data.Length + 4)));
            return chunk;
        }

        static uint Crc(ReadOnlySpan<byte> data)
        {
            uint crc = uint.MaxValue;
            foreach (byte value in data)
            {
                crc ^= value;
                for (int bit = 0; bit < 8; bit++)
                    crc = (crc & 1) == 0 ? crc >> 1 : (crc >> 1) ^ 0xEDB88320;
            }
            return ~crc;
        }
    }
}
