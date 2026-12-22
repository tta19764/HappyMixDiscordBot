import type { IconName } from '@/components/icons';
import type { TextKey } from '@/lib/i18n';

export interface Page {
  label: TextKey;
  icon: IconName;
  /** An address on this site. Pages that haven't moved to /app yet open in the current site. */
  href: string;
  ownerOnly?: boolean;
}

export type AreaKey = 'home' | 'plan' | 'groups' | 'games' | 'server' | 'me' | 'admin';

export interface Area {
  key: AreaKey;
  label: TextKey;
  icon: IconName;
  pages: Page[];
}

export const homeHref = (server: string) => `/app/servers/${server}`;

/** The seven areas of the menu and their pages. The admin area is for administrators. */
export const areas = (server: string): Area[] => [
  {
    key: 'home',
    label: 'Area_Home',
    icon: 'home',
    pages: [{ label: 'Area_Home', icon: 'home', href: homeHref(server) }],
  },
  {
    key: 'plan',
    label: 'Area_Plan',
    icon: 'plan',
    pages: [
      { label: 'Events', icon: 'events', href: `${homeHref(server)}/events` },
      { label: 'Polls_Title', icon: 'votes', href: `${homeHref(server)}/votes` },
      { label: 'Availability', icon: 'availability', href: `${homeHref(server)}/availability` },
    ],
  },
  {
    key: 'groups',
    label: 'Area_Groups',
    icon: 'groups',
    pages: [{ label: 'Area_Groups', icon: 'groups', href: `${homeHref(server)}/groups` }],
  },
  {
    key: 'games',
    label: 'Area_Games',
    icon: 'games',
    pages: [
      { label: 'Features_Title', icon: 'trophy', href: `${homeHref(server)}/games` },
      { label: 'Esports_Title', icon: 'shield', href: `${homeHref(server)}/esports` },
      { label: 'GameNews_Title', icon: 'news', href: `${homeHref(server)}/news` },
      { label: 'Clips_Title', icon: 'clips', href: `${homeHref(server)}/clips` },
    ],
  },
  {
    key: 'server',
    label: 'Area_Server',
    icon: 'server',
    pages: [
      { label: 'Members_Title', icon: 'server', href: `${homeHref(server)}/people` },
      { label: 'Lb_Title', icon: 'leaderboard', href: `${homeHref(server)}/leaderboard` },
      { label: 'Coins_Title', icon: 'coin', href: `${homeHref(server)}/coins` },
      { label: 'Soundpad_Title', icon: 'sound', href: `${homeHref(server)}/soundpad` },
    ],
  },
  {
    key: 'me',
    label: 'Area_Me',
    icon: 'me',
    pages: [
      { label: 'Profile_Title', icon: 'me', href: `${homeHref(server)}/me` },
      { label: 'Games_Title', icon: 'games', href: `${homeHref(server)}/my-games` },
      { label: 'Inv_Title', icon: 'backpack', href: `${homeHref(server)}/inventory` },
      { label: 'Page_Accounts', icon: 'links', href: `${homeHref(server)}/me/accounts` },
    ],
  },
  {
    key: 'admin',
    label: 'Area_Admin',
    icon: 'admin',
    pages: [
      { label: 'Settings', icon: 'settings', href: `/app/servers/${server}/settings` },
      { label: 'Activity_Title', icon: 'activity', href: `${homeHref(server)}/activity` },
      { label: 'Newcomers_Title', icon: 'newcomer', href: `${homeHref(server)}/membership` },
      { label: 'Page_LinkedAccounts', icon: 'links', href: `${homeHref(server)}/account-links` },
      { label: 'Logs_Title', icon: 'logs', href: `${homeHref(server)}/logs` },
      { label: 'Dev_Title', icon: 'code', href: `${homeHref(server)}/developer`, ownerOnly: true },
    ],
  },
];

/** The areas and pages this person may open. */
export const areasFor = (server: string, administrator: boolean, botOwner: boolean) =>
  areas(server)
    .filter((area) => administrator || area.key !== 'admin')
    .map((area) => ({ ...area, pages: area.pages.filter((page) => botOwner || !page.ownerOnly) }));
