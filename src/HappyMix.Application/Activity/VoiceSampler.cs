using HappyMix.Application.Abstractions.Activity;

namespace HappyMix.Application.Activity;

/// <summary>
/// Adds up voice minutes from one sample a minute per member in voice. Muted minutes are held back: a mute that ends
/// within <see cref="VoiceHabits.MuteGrace"/> counts as normal time, a longer one means the member stepped away and the
/// whole muted stretch is dropped.
/// </summary>
public sealed class VoiceSampler
{
    private readonly object gate = new();
    private readonly Dictionary<(ulong Guild, ulong User, DateTimeOffset Hour), double> counted = [];
    private readonly Dictionary<(ulong Guild, ulong User), (DateTimeOffset Since, List<(DateTimeOffset Hour, double Weight)> Held)> muted = [];

    /// <summary>One minute of a member in voice, weighed by <see cref="VoiceHabits.Weight"/>.</summary>
    public void Sample(ulong guildId, ulong userId, DateTimeOffset now, bool isMuted, double weight)
    {
        var key = (guildId, userId);
        var hour = VoiceHabits.HourOf(now);
        lock (gate)
        {
            if (isMuted)
            {
                if (!muted.TryGetValue(key, out var stretch))
                    muted[key] = stretch = (now, []);
                if (now - stretch.Since <= VoiceHabits.MuteGrace)
                    stretch.Held.Add((hour, weight));
                else
                    stretch.Held.Clear();
                return;
            }
            Release(key);
            Add(guildId, userId, hour, weight);
        }
    }

    /// <summary>Members no longer in voice: a short mute just before leaving still counts.</summary>
    public void KeepOnly(IReadOnlySet<(ulong Guild, ulong User)> inVoice)
    {
        lock (gate)
            foreach (var key in muted.Keys.Where(key => !inVoice.Contains(key)).ToArray())
                Release(key);
    }

    /// <summary>The minutes counted since the last call.</summary>
    public IReadOnlyList<VoiceMinutes> Take()
    {
        lock (gate)
        {
            var minutes = counted.Where(item => item.Value > 0)
                .Select(item => new VoiceMinutes(item.Key.Guild, item.Key.User, item.Key.Hour, item.Value)).ToArray();
            counted.Clear();
            return minutes;
        }
    }

    private void Release((ulong Guild, ulong User) key)
    {
        if (!muted.Remove(key, out var stretch))
            return;
        foreach (var (hour, weight) in stretch.Held)
            Add(key.Guild, key.User, hour, weight);
    }

    private void Add(ulong guildId, ulong userId, DateTimeOffset hour, double weight)
    {
        if (weight > 0)
            counted[(guildId, userId, hour)] = counted.GetValueOrDefault((guildId, userId, hour)) + weight;
    }
}
