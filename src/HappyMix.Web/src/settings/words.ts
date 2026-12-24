import type { ServerName, SettingsPage as ServerPage, ServerSetting } from '@/api/generated';
import type { IconName } from '@/components/icons';
import type { TextKey } from '@/lib/textKey';
import { releaseChannel, releaseServer } from './values';

type T = ((key: TextKey, ...values: (string | number)[]) => string) & { language: string };

/** What the controls need to know. The bot's own settings also choose among servers. */
export type Page = ServerPage & { servers?: ServerName[] };

export const sectionIcons: Record<string, IconName> = {
  members: 'groups',
  leaderboard: 'leaderboard',
  events: 'events',
  clips: 'clips',
  coins: 'coin',
  soundpad: 'sound',
  esports: 'trophy',
  community: 'groups',
  logs: 'logs',
  releases: 'news',
};

/** Texts are named after the setting: Cfg_coins_voice and Cfg_coins_voice_Hint. Both games share theirs. */
export const textKey = (key: string, end = '') =>
  `Cfg_${key.replace(/^(cs2|dota2)\./, 'game.').replaceAll('.', '_')}${end}` as TextKey;

export const gameSections = ['cs2', 'dota2'];

/** What a setting's row says when its value can't be saved. */
export const wrongText = (t: T, setting: ServerSetting) =>
  setting.kind === 'number'
    ? t('Cfg_WrongNumber', setting.min ?? 0, setting.max ?? 0)
    : t(
        setting.kind === 'teamNames'
          ? 'Cfg_WrongNames'
          : setting.unit === 'language'
            ? 'Cfg_WrongLanguages'
            : 'Cfg_WrongWords',
      );

const languages: Record<string, string> = { en: 'English', uk: 'Українська', ru: 'Русский' };
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function choiceText(t: T, page: Page, setting: ServerSetting, choice: string) {
  if (setting.key === releaseServer)
    return (
      page.servers?.find(({ id }) => id === choice)?.name ?? t(choice === '0' ? 'Cfg_OnlyServer' : 'Cfg_ServerGone')
    );
  if (setting.key.endsWith('.language'))
    return choice ? (languages[choice] ?? choice) : t('Cfg_LanguageUsual', languages[setting.inherited ?? ''] ?? '');
  const day = weekdays.indexOf(choice);
  if (day < 0) return t(textKey(`${setting.key}.${choice}`));
  // 1 January 2023 was a Sunday.
  return new Intl.DateTimeFormat(t.language, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2023, 0, 1 + day));
}

/** What happens while no channel is chosen. */
export function noChannel(t: T, page: Page, { key }: ServerSetting) {
  if (key === releaseChannel) return t('Cfg_NoReleases');
  if (key === 'coins.penaltyChannel') return t('Cfg_NoChannel');
  if (key.endsWith('2.channel')) return t('Cfg_ServerChannel');
  if (key === 'esports.weeklyChannel') return t('Cfg_AnnouncementChannel');
  return page.defaultChannel ? t('Cfg_BotDefaultNamed', page.defaultChannel) : t('Cfg_BotDefault');
}

/** A setting's default in words. */
export function valueText(t: T, page: Page, setting: ServerSetting) {
  const value = setting.default;
  switch (setting.kind) {
    case 'toggle':
      return t(value === 'true' ? 'Cfg_On' : 'Cfg_Off');
    case 'choice':
      return choiceText(t, page, setting, value);
    case 'channel':
      return noChannel(t, page, setting);
    case 'roles':
      return t('Cfg_NoRoles');
    case 'role':
      return t('Cfg_NoPing');
    case 'order':
      return t('Cfg_OrderUsual');
    default:
      return value;
  }
}

/** Every setting of a price of looks that a single look without its own price follows. */
export const kindPrices = {
  badge: 'lookBadge',
  name: 'lookName',
  font: 'lookFont',
  plate: 'lookPlate',
  effect: 'lookEffect',
  frame: 'lookFrame',
} as const;
