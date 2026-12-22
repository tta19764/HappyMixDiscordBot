import type { ServerSetting } from '@/api/generated';

export type Values = Record<string, string>;

/** What the page shows: the saved values with the unsaved ones over them. */
export const current = (settings: ServerSetting[], edits: Values): Values =>
  Object.fromEntries(settings.map((setting) => [setting.key, edits[setting.key] ?? setting.value]));

export const releaseServer = 'releases.server';
export const releaseChannel = 'releases.channel';

/** The saved values that a save replaces, for undoing it. Another server also drops the channel. */
export const beforeSave = (settings: ServerSetting[], changes: Values): Values =>
  Object.fromEntries(
    settings
      .filter(({ key }) => key in changes || (key === releaseChannel && releaseServer in changes))
      .map(({ key, value }) => [key, value]),
  );

/** One more edit; going back to the saved value is no edit. */
export function edited(settings: ServerSetting[], edits: Values, key: string, value: string): Values {
  const { [key]: _, ...rest } = edits;
  // A channel belongs to its server.
  if (key === releaseServer) delete rest[releaseChannel];
  return settings.find((setting) => setting.key === key)?.value === value ? rest : { ...rest, [key]: value };
}

/** The items of a list with commas. */
export const items = (value?: string | null) =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

/** The handle in a Twitch link or a typed name; undefined when it is neither. */
export const twitchHandle = (text: string) =>
  /^(?:https:\/\/(?:www\.)?twitch\.tv\/)?(\w{1,25})\/?$/.exec(text.trim())?.[1]?.toLowerCase();

export function isValid({ kind, min, max, unit }: ServerSetting, value: string) {
  switch (kind) {
    case 'number':
      return /^\d+$/.test(value) && Number(value) >= (min ?? 0) && Number(value) <= (max ?? Number.MAX_SAFE_INTEGER);
    case 'words': {
      const words = items(value);
      return (
        words.length <= (max ?? 10) &&
        value.length <= 200 &&
        words.every((word) => (unit === 'language' ? /^[a-z-]{2,8}$/i.test(word) : word.length <= 25))
      );
    }
    case 'teamNames':
      return (
        value === 'default' ||
        value.split('\n').every((line) => !line.trim() || /^[^,=]{1,40}=\s*[1-9]\d*\s*$/.test(line))
      );
    default:
      return true;
  }
}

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
