import type { DayOfWeek, InventoryCurrency } from '@/api/generated';
import { noon } from '@/lib/dates';
import type { T } from './text';

const locales = { en: 'en-GB', uk: 'uk-UA', ru: 'ru-RU' };

export { noon };
export const symbols: Record<InventoryCurrency, string> = { usd: '$', eur: '€', uah: '₴' };
export const weekdays: DayOfWeek[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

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
  const dayShortMonth = part({ day: 'numeric', month: 'short' });
  const date = part({ day: 'numeric', month: 'short', year: 'numeric' });
  const month = part({ month: 'long' });
  const shortWeekday = part({ weekday: 'short' });
  const number = (value: number, digits = 0) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
  /** Money with its sign where the language puts it; the phone's engine doesn't know every short sign. */
  const amount = (value: number, currency: string, least: number, most: number, signed = false) => {
    const digits = new Intl.NumberFormat(locale, { minimumFractionDigits: least, maximumFractionDigits: most });
    const size = digits.format(Math.abs(value));
    const symbol = symbols[currency.toLowerCase() as InventoryCurrency] ?? currency;
    const sign = value < 0 ? '−' : signed && value > 0 ? '+' : '';
    return t.language === 'en' ? `${sign}${symbol}${size}` : `${sign}${size}\u00a0${symbol}`;
  };
  const span = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    if (hours === 0) return t('Minutes', minutes);
    return minutes % 60 === 0 ? t('Hours', number(hours)) : t('HoursMinutes', number(hours), minutes % 60);
  };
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
    number,
    percent: (value: number) => `${Math.round(value)}%`,
    /** +35 or −20. */
    signed: (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${number(Math.abs(value))}`,
    seconds: (value: number) => span(Math.floor(value / 60)),
    /** Time in a game: whole hours once there are many. */
    played: (minutes: number) => span(minutes < 600 ? Math.max(1, Math.round(minutes)) : Math.round(minutes / 60) * 60),
    /** The name of a day of the week. */
    weekdayName: (day: DayOfWeek, short = false) =>
      capital((short ? shortWeekday : weekday)(new Date(Date.UTC(2024, 0, weekdays.indexOf(day) + 1, 12)))),
    /** The exact price of one thing. */
    price: (value: number, currency: string, signed?: boolean) => amount(value, currency, 2, 2, signed),
    /** A sum: whole once it is large. */
    money: (value: number, currency: string, signed?: boolean) =>
      amount(value, currency, 0, Math.abs(value) >= 100 ? 0 : 2, signed),
    /** Hryvnias; the phone's engine doesn't know the short sign on every version. */
    hryvnias: (value: number) => `${number(value, 2)} ₴`,
    dayMonth,
    dayShortMonth,
    date,
    /** The name of the month of a date (2026-12-24). */
    month: (day: string) => capital(month(noon(day))),
    shortWeekday: (day: string) => capital(shortWeekday(noon(day))),
    /** Two dates (2026-12-24) as 24 Dec 2026 – 3 Jan 2027; one when they are the same. */
    range(from: string, to: string) {
      if (from === to) return date(noon(from));
      const first = from.slice(0, 4) === to.slice(0, 4) ? dayShortMonth : date;
      return `${first(noon(from))} – ${date(noon(to))}`;
    },
    /** A date and time; the year instead of the time when it is long ago. */
    moment: (at: string | Date, now = new Date()) =>
      Math.abs(daysAway(at, now)) > 300 ? date(at) : `${dayMonth(at)}, ${time(at)}`,
    /** 1 h 20 min. */
    span,
    duration: (from: string | Date, now = new Date()) =>
      span(Math.max(1, Math.floor((now.getTime() - new Date(from).getTime()) / 60_000))),
    ago(at: string | Date, now = new Date()) {
      const minutes = Math.floor((now.getTime() - new Date(at).getTime()) / 60_000);
      if (minutes < 1) return t('Ago_Now');
      if (minutes < 60) return t('Ago_Minutes', minutes);
      const days = -daysAway(at, now);
      if (days === 0) return t('Ago_Hours', Math.floor(minutes / 60));
      if (days === 1) return t('Ago_Yesterday');
      return days > 300 ? date(at) : dayMonth(at);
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
