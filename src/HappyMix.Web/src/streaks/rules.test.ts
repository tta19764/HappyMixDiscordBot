import { describe, expect, it } from 'vitest';
import type { StreakCard, StreaksPage } from '@/api/generated';
import { goodStreak, markDay, newStreak, placeOf, streakInput, withPlace } from './rules';

const streak: StreakCard = {
  id: 'a',
  name: 'TikTok',
  days: 12,
  doneToday: false,
  firstAt: 1080,
  every: 60,
  target: 'channel',
  channelId: '50',
  channelName: 'general',
  enabled: true,
  week: [
    { day: '2026-12-24', done: true, canMark: true },
    { day: '2026-12-25', done: false, canMark: true },
  ],
};
const page: StreaksPage = { today: '2026-12-25', streaks: [streak], channels: [], intervals: [0, 60], most: 20 };

describe('streaks', () => {
  it('count today at once when it is marked, and only once', () => {
    const done = markDay('a', '2026-12-25', true)(page);
    expect(done.streaks[0]).toMatchObject({ days: 13, doneToday: true });
    expect(markDay('a', '2026-12-25', true)(done).streaks[0]?.days).toBe(13);
    expect(markDay('a', '2026-12-25', false)(done).streaks).toEqual([streak]);
    expect(markDay('b', '2026-12-25', true)(page)).toEqual(page);
  });

  it('are changed without today among their days', () => {
    expect(streakInput(streak).days).toBe(12);
    expect(streakInput({ ...streak, days: 13, doneToday: true }).days).toBe(12);
  });

  it('go to a private message, the app or a channel', () => {
    expect(placeOf(streak)).toBe('50');
    expect(withPlace(newStreak, '50')).toMatchObject({ target: 'channel', channelId: '50' });
    expect(withPlace(streakInput(streak), 'app')).toMatchObject({ target: 'app', channelId: null });
  });

  it('need a name and whole days', () => {
    expect(goodStreak(newStreak)).toBe(false);
    expect(goodStreak({ ...newStreak, name: 'Reading' })).toBe(true);
    expect(goodStreak({ ...newStreak, name: 'Reading', days: Number.NaN })).toBe(false);
  });
});
