import { useMemo } from 'react';
import type { DayOfWeek } from '@/api/generated';
import { type T, useText } from './useText';

const locales = { en: 'en-GB', uk: 'uk-UA', ru: 'ru-RU' };
const minute = 60_000;

/** Monday first, as everywhere on the site. */
export const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
/** The middle of a date (2026-12-24), so that showing it in any time zone keeps the date. */
export const noon = (date: string) => new Date(`${date}T12:00:00Z`);
export const addDays = (date: string, days: number) =>
  new Date(noon(date).getTime() + days * 86_400_000).toISOString().slice(0, 10);

/** Dates, times and numbers in the reader's language and the server's time zone. */
export function createFormat(t: T, timeZone: string) {
  const locale = locales[t.language];
  const part = (options: Intl.DateTimeFormatOptions) => {
    const format = new Intl.DateTimeFormat(locale, { ...options, timeZone });
    return (at: string | Date) => format.format(new Date(at));
  };
  const time = part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const weekday = part({ weekday: 'long' });
  const dayMonth = part({ day: 'numeric', month: 'long' });
  const dayShortMonth = part({ day: 'numeric', month: 'short' });
  const fullDay = part({ weekday: 'long', day: 'numeric', month: 'long' });
  const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' });
  const capital = (value: string) => value.charAt(0).toLocaleUpperCase(locale) + value.slice(1);
  const number = new Intl.NumberFormat(locale);
  const shortDate = part({ weekday: 'short', day: 'numeric', month: 'short' });
  const date = part({ day: 'numeric', month: 'short', year: 'numeric' });
  const dateRange = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone });
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const weekdayOf = (style: 'long' | 'short', at: Date) =>
    capital(new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(at));

  /** Whole days between today and the date, in the server's time zone. */
  const daysAway = (at: string | Date, now: Date) =>
    Math.round((Date.parse(isoDay.format(new Date(at))) - Date.parse(isoDay.format(now))) / 86_400_000);

  const span = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    if (hours === 0) return t('Minutes', minutes);
    return minutes % 60 === 0
      ? t('Hours', number.format(hours))
      : t('HoursMinutes', number.format(hours), minutes % 60);
  };

  return {
    time,
    /** 24 Dec 2026. */
    date,
    /** A date and time; the year instead of the time when it is long ago. */
    moment: (at: string | Date, now = new Date()) =>
      Math.abs(daysAway(at, now)) > 300 ? date(at) : `${dayMonth(at)}, ${time(at)}`,
    /** In 3 minutes, in 2 hours. */
    ahead: (at: string | Date, now = new Date()) => {
      const minutes = Math.max(0, Math.round((new Date(at).getTime() - now.getTime()) / minute));
      return minutes < 90 ? relative.format(minutes, 'minute') : relative.format(Math.round(minutes / 60), 'hour');
    },
    /** A length of time in its largest whole unit: 7 days, 12 hours, 90 minutes. */
    amount: (minutes: number) => {
      const [value, unit] =
        minutes >= 2880 && minutes % 1440 === 0
          ? [minutes / 1440, 'day']
          : minutes >= 60 && minutes % 60 === 0
            ? [minutes / 60, 'hour']
            : [minutes, 'minute'];
      return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(value);
    },
    /** Seconds as 1 h 20 min. */
    seconds: (value: number) => span(Math.floor(value / 60)),
    dayMonth,
    dayShortMonth,
    /** Two dates (2026-12-24) as 24 Dec – 3 Jan 2027; one when they are the same. */
    range: (from: string, to: string) => (from === to ? date(noon(from)) : dateRange.formatRange(noon(from), noon(to))),
    /** The name of a month, 1 to 12. */
    month: (value: number) =>
      capital(
        new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(
          new Date(Date.UTC(2024, value - 1, 1)),
        ),
      ),
    /** Thu, 24 Dec. */
    shortDate: (at: string | Date) => capital(shortDate(at)),
    /** The date in the server's time zone, as 2026-12-24. */
    dateOf: (at: string | Date) => isoDay.format(new Date(at)),
    /** The name of a weekday, or of a date's (2026-12-24). */
    weekday: (day: DayOfWeek | string, style: 'long' | 'short' = 'long') => {
      const index = weekdays.indexOf(day as DayOfWeek);
      return weekdayOf(style, index < 0 ? noon(day) : new Date(Date.UTC(2024, 0, index + 1)));
    },
    /** Minutes of a day as 09:30; 24:00 is the end of the day. */
    minutes: (value: number) =>
      `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`,
    fullDay: (at: Date) => capital(fullDay(at)),
    hourNow: (now = new Date()) => Number(hour.format(now)),
    daysAway: (at: string | Date, now = new Date()) => daysAway(at, now),
    /** Today, Tomorrow, a weekday within a week, or a date. */
    day(at: string | Date, now = new Date()) {
      const days = daysAway(at, now);
      if (days === 0) return t('Today');
      if (days === 1) return t('Tomorrow');
      return days > 1 && days < 7 ? capital(weekday(at)) : dayMonth(at);
    },
    number: (value: number, digits = 0) =>
      digits === 0
        ? number.format(value)
        : new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value),
    percent: (value: number) => `${Math.round(value)}%`,
    /** +35 or −20. */
    signed: (value: number) => new Intl.NumberFormat(locale, { signDisplay: 'exceptZero' }).format(value),
    /** The exact price of one thing; sums use money. */
    price: (value: number, currency: string, signed = false) =>
      new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        currencyDisplay: 'narrowSymbol',
        signDisplay: signed ? 'exceptZero' : 'auto',
      }).format(value),
    money: (value: number, currency: string, signed = false) =>
      new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        currencyDisplay: 'narrowSymbol',
        maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 2,
        minimumFractionDigits: 0,
        signDisplay: signed ? 'exceptZero' : 'auto',
      }).format(value),
    /** 20, or 20:30. */
    clock: (hours: number) => {
      const minutes = Math.round((hours % 1) * 60);
      return minutes === 0 ? String(Math.floor(hours)) : `${Math.floor(hours)}:${String(minutes).padStart(2, '0')}`;
    },
    /** Time in a game, from minutes: 1 h 20 min, and whole hours once there are many. */
    played: (minutes: number) => span(minutes < 600 ? Math.max(1, Math.round(minutes)) : Math.round(minutes / 60) * 60),
    /** 1 h 20 min. */
    duration(from: string | Date, to: string | Date = new Date()) {
      const minutes = Math.max(1, Math.floor((new Date(to).getTime() - new Date(from).getTime()) / minute));
      return span(minutes);
    },
    ago(at: string | Date, now = new Date()) {
      const minutes = Math.floor((now.getTime() - new Date(at).getTime()) / minute);
      if (minutes < 1) return t('Ago_Now');
      if (minutes < 60) return t('Ago_Minutes', minutes);
      const days = -daysAway(at, now);
      if (days === 0) return t('Ago_Hours', Math.floor(minutes / 60));
      if (days === 1) return t('Ago_Yesterday');
      return days > 300 ? date(at) : dayMonth(at);
    },
    left(until: string | Date, now = new Date()) {
      const minutes = Math.max(0, Math.floor((new Date(until).getTime() - now.getTime()) / minute));
      if (minutes < 60) return t('Needs_MinutesLeft', minutes);
      return minutes < 48 * 60
        ? t('Needs_HoursLeft', Math.floor(minutes / 60))
        : t('Needs_DaysLeft', Math.floor(minutes / 1440));
    },
    list: (names: string[]) => new Intl.ListFormat(locale).format(names),
  };
}

export type Format = ReturnType<typeof createFormat>;

export function useFormatIn(timeZone: string) {
  const t = useText();
  return useMemo(() => createFormat(t, timeZone), [t, timeZone]);
}
