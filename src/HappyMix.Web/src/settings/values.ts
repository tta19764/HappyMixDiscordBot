import type { ServerSetting } from '@/api/generated';

export type Values = Record<string, string>;

/** What the page shows: the saved values with the unsaved ones over them. */
export const current = (settings: ServerSetting[], edits: Values): Values =>
  Object.fromEntries(settings.map((setting) => [setting.key, edits[setting.key] ?? setting.value]));

/** One more edit; going back to the saved value is no edit. */
export function edited(settings: ServerSetting[], edits: Values, key: string, value: string): Values {
  const { [key]: _, ...rest } = edits;
  return settings.find((setting) => setting.key === key)?.value === value ? rest : { ...rest, [key]: value };
}

export const isValid = ({ kind, min, max }: ServerSetting, value: string) =>
  kind !== 'number' ||
  (/^\d+$/.test(value) && Number(value) >= (min ?? 0) && Number(value) <= (max ?? Number.MAX_SAFE_INTEGER));

/** Numbers worked out from the values, for hints that say what a setting means in practice. */
export function example(key: string, values: Values): string | undefined {
  const number = (name: string) => Number(values[name]) || 0;
  switch (key) {
    case 'coins.voice':
      return String(number('coins.voice') * 4);
    case 'coins.message':
      return String(number('coins.message') * number('coins.messagesPerDay'));
    case 'esports.lead': {
      const at = (20 * 60 - number('esports.lead') + 1440) % 1440;
      return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
    }
  }
}

/** Every word has to be somewhere in the text. */
export const matches = (text: string, search: string) =>
  search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.toLowerCase().includes(word));
