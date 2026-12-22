import { useMemo } from 'react';
import { type T, useText } from './useText';

const locales = { en: 'en-GB', uk: 'uk-UA', ru: 'ru-RU' };
const minute = 60_000;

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
  const fullDay = part({ weekday: 'long', day: 'numeric', month: 'long' });
  const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' });
  const capital = (value: string) => value.charAt(0).toLocaleUpperCase(locale) + value.slice(1);
  const number = new Intl.NumberFormat(locale);

  /** Whole days between today and the date, in the server's time zone. */
  const daysAway = (at: string | Date, now: Date) =>
    Math.round((Date.parse(isoDay.format(new Date(at))) - Date.parse(isoDay.format(now))) / 86_400_000);

  return {
    time,
    dayMonth,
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
    /** 1 h 20 min. */
    duration(from: string | Date, to: string | Date = new Date()) {
      const minutes = Math.max(1, Math.floor((new Date(to).getTime() - new Date(from).getTime()) / minute));
      const hours = Math.floor(minutes / 60);
      if (hours === 0) return t('Minutes', minutes);
      return minutes % 60 === 0 ? t('Hours', hours) : t('HoursMinutes', hours, minutes % 60);
    },
    ago(at: string | Date, now = new Date()) {
      const minutes = Math.floor((now.getTime() - new Date(at).getTime()) / minute);
      if (minutes < 1) return t('Ago_Now');
      if (minutes < 60) return t('Ago_Minutes', minutes);
      const days = -daysAway(at, now);
      if (days === 0) return t('Ago_Hours', Math.floor(minutes / 60));
      return days === 1 ? t('Ago_Yesterday') : dayMonth(at);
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
