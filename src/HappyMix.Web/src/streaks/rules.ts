import type { StreakCard, StreakInput, StreaksPage, StreakTarget } from '@/api/generated';
import type { TextKey } from '@/lib/textKey';

export const streakParts = [['streaks']];

/** What people often keep going; anything else can be typed. */
export const streakNames = ['TikTok', 'Snapchat', 'Duolingo'];
export const mostStreakName = 60;
export const mostStreakDays = 10_000;

export const everyText = (minutes: number) => `Streaks_Every_${minutes}` as TextKey;

export const newStreak: StreakInput = {
  name: '',
  firstAt: 18 * 60,
  every: 60,
  target: 'message',
  channelId: null,
  enabled: true,
  days: 0,
};

/** What its owner can change; today isn't among the days there. */
export const streakInput = (streak: StreakCard): StreakInput => ({
  name: streak.name,
  firstAt: streak.firstAt,
  every: streak.every,
  target: streak.target,
  channelId: streak.channelId,
  enabled: streak.enabled,
  days: streak.days - (streak.doneToday ? 1 : 0),
});

/** One choice for where reminders go: "message", "app" or a channel's id. */
export const placeOf = ({ target, channelId }: { target: StreakTarget; channelId: string | null }) =>
  target === 'channel' ? (channelId ?? '') : target;
export const withPlace = (streak: StreakInput, place: string): StreakInput =>
  place === 'message' || place === 'app'
    ? { ...streak, target: place, channelId: null }
    : { ...streak, target: 'channel', channelId: place };

export const goodStreak = ({ name, days }: StreakInput) =>
  name.trim().length > 0 && Number.isInteger(days) && days >= 0 && days <= mostStreakDays;

/** How the page looks once a day is marked or not, until the server answers. */
export const markDay =
  (id: string, day: string, done: boolean) =>
  (page: StreaksPage): StreaksPage => ({
    ...page,
    streaks: page.streaks.map((streak) =>
      streak.id === id && streak.week.some((one) => one.day === day && one.done !== done)
        ? {
            ...streak,
            // Whatever yesterday joins together, the server counts.
            days: day === page.today ? streak.days + (done ? 1 : -1) : streak.days,
            doneToday: day === page.today ? done : streak.doneToday,
            week: streak.week.map((one) => (one.day === day ? { ...one, done } : one)),
          }
        : streak,
    ),
  });
