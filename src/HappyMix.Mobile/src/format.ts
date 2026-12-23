import type { T } from './text';

const locales = { en: 'en-GB', uk: 'uk-UA', ru: 'ru-RU' };

/** The middle of a date (2026-12-24), so that showing it in any time zone keeps the date. */
export const noon = (date: string) => new Date(`${date}T12:00:00Z`);

/** Dates and times in the reader's language and the server's time zone. A smaller copy of the site's: the phone's engine lacks parts of Intl. */
export function createFormat(t: T, timeZone: string) {
  const locale = locales[t.language];
  const part = (options: Intl.DateTimeFormatOptions) => {
    const format = new Intl.DateTimeFormat(locale, { ...options, timeZone });
    return (at: string | Date) => format.format(new Date(at));
  };
  const time = part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const weekday = part({ weekday: 'long' });
  const dayMonth = part({ day: 'numeric', month: 'long' });
  const fullDay = part({ weekday: 'long', day: 'numeric', month: 'long' });
  const shortDate = part({ weekday: 'short', day: 'numeric', month: 'short' });
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  });
  const read = (at: string | Date) =>
    Object.fromEntries(parts.formatToParts(new Date(at)).map((item) => [item.type, item.value]));
  const dateOf = (at: string | Date) => {
    const { year, month, day } = read(at);
    return `${year}-${month}-${day}`;
  };
  const capital = (value: string) => value.charAt(0).toLocaleUpperCase() + value.slice(1);
  /** Whole days between today and the date, in the server's time zone. */
  const daysAway = (at: string | Date, now = new Date()) =>
    Math.round((Date.parse(dateOf(at)) - Date.parse(dateOf(now))) / 86_400_000);

  return {
    time,
    dateOf,
    daysAway,
    hourNow: (now = new Date()) => Number(read(now).hour),
    fullDay: (at: string | Date) => capital(fullDay(at)),
    shortDate: (at: string | Date) => capital(shortDate(at)),
    /** Today, Tomorrow, a weekday within a week, or a date. */
    day(at: string | Date, now = new Date()) {
      const days = daysAway(at, now);
      if (days === 0) return t('Today');
      if (days === 1) return t('Tomorrow');
      return days > 1 && days < 7 ? capital(weekday(at)) : dayMonth(at);
    },
    /** Minutes of a day as 09:30; 24:00 is the end of the day. */
    minutes: (value: number) =>
      `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`,
    left(until: string | Date, now = new Date()) {
      const minutes = Math.max(0, Math.floor((new Date(until).getTime() - now.getTime()) / 60_000));
      if (minutes < 60) return t('Needs_MinutesLeft', minutes);
      return minutes < 48 * 60
        ? t('Needs_HoursLeft', Math.floor(minutes / 60))
        : t('Needs_DaysLeft', Math.floor(minutes / 1440));
    },
  };
}

export type Format = ReturnType<typeof createFormat>;
