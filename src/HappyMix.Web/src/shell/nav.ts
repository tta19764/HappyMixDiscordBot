import type { IconName } from '@/components/icons';
import type { TextKey } from '@/lib/textKey';

export interface Page {
  label: TextKey;
  icon: IconName;
  /** An address on this site. Pages that haven't moved to /app yet open in the current site. */
  href: string;
  /** What one does there, for the Help page. */
  help: TextKey;
  ownerOnly?: boolean;
}

export type AreaKey = 'home' | 'plan' | 'groups' | 'games' | 'server' | 'me' | 'other' | 'admin';

export interface Area {
  key: AreaKey;
  label: TextKey;
  icon: IconName;
  pages: Page[];
}

export const homeHref = (server: string) => `/app/servers/${server}`;

/** The eight areas of the menu and their pages. The admin area is for administrators. */
export const areas = (server: string): Area[] => [
  {
    key: 'home',
    label: 'Area_Home',
    icon: 'home',
    pages: [{ label: 'Area_Home', icon: 'home', href: homeHref(server), help: 'Help_Home' }],
  },
  {
    key: 'plan',
    label: 'Area_Plan',
    icon: 'plan',
    pages: [
      { label: 'Events', icon: 'events', href: `${homeHref(server)}/events`, help: 'Help_Events' },
      { label: 'Polls_Title', icon: 'votes', href: `${homeHref(server)}/votes`, help: 'Help_Votes' },
      {
        label: 'Availability',
        icon: 'availability',
        href: `${homeHref(server)}/availability`,
        help: 'Help_Availability',
      },
    ],
  },
  {
    key: 'groups',
    label: 'Area_Groups',
    icon: 'groups',
    pages: [{ label: 'Area_Groups', icon: 'groups', href: `${homeHref(server)}/groups`, help: 'Help_Groups' }],
  },
  {
    key: 'games',
    label: 'Area_Games',
    icon: 'games',
    pages: [
      { label: 'Features_Title', icon: 'trophy', href: `${homeHref(server)}/games`, help: 'Help_Games' },
      { label: 'Esports_Title', icon: 'shield', href: `${homeHref(server)}/esports`, help: 'Help_Esports' },
      { label: 'GameNews_Title', icon: 'news', href: `${homeHref(server)}/news`, help: 'Help_News' },
      { label: 'Clips_Title', icon: 'clips', href: `${homeHref(server)}/clips`, help: 'Help_Clips' },
    ],
  },
  {
    key: 'server',
    label: 'Area_Server',
    icon: 'server',
    pages: [
      { label: 'Members_Title', icon: 'server', href: `${homeHref(server)}/people`, help: 'Help_Members' },
      { label: 'Lb_Title', icon: 'leaderboard', href: `${homeHref(server)}/leaderboard`, help: 'Help_Leaderboard' },
      { label: 'Coins_Title', icon: 'coin', href: `${homeHref(server)}/coins`, help: 'Help_Coins' },
      { label: 'Soundpad_Title', icon: 'sound', href: `${homeHref(server)}/soundpad`, help: 'Help_Soundpad' },
    ],
  },
  {
    key: 'me',
    label: 'Area_Me',
    icon: 'me',
    pages: [
      { label: 'Profile_Title', icon: 'me', href: `${homeHref(server)}/me`, help: 'Help_Profile' },
      { label: 'Games_Title', icon: 'games', href: `${homeHref(server)}/my-games`, help: 'Help_MyGames' },
      { label: 'Inv_Title', icon: 'backpack', href: `${homeHref(server)}/inventory`, help: 'Help_Inventory' },
      { label: 'Streaks_Title', icon: 'flame', href: `${homeHref(server)}/streaks`, help: 'Help_Streaks' },
      { label: 'Page_Accounts', icon: 'links', href: `${homeHref(server)}/me/accounts`, help: 'Help_Accounts' },
    ],
  },
  {
    key: 'other',
    label: 'Area_Other',
    icon: 'other',
    pages: [
      { label: 'Calendar_Title', icon: 'calendar', href: `${homeHref(server)}/calendar`, help: 'Help_Calendar' },
      { label: 'Anime_Title', icon: 'play', href: `${homeHref(server)}/anime`, help: 'Help_Anime' },
      { label: 'Places_Title', icon: 'map', href: `${homeHref(server)}/places`, help: 'Help_Places' },
      { label: 'Parcels_Title', icon: 'parcel', href: `${homeHref(server)}/parcels`, help: 'Help_Parcels' },
    ],
  },
  {
    key: 'admin',
    label: 'Area_Admin',
    icon: 'admin',
    pages: [
      { label: 'Settings', icon: 'settings', href: `/app/servers/${server}/settings`, help: 'Help_Settings' },
      { label: 'Activity_Title', icon: 'activity', href: `${homeHref(server)}/activity`, help: 'Help_Activity' },
      { label: 'Newcomers_Title', icon: 'newcomer', href: `${homeHref(server)}/membership`, help: 'Help_Newcomers' },
      { label: 'Role_Title', icon: 'shield', href: `${homeHref(server)}/roles`, help: 'Help_Roles' },
      { label: 'Page_LinkedAccounts', icon: 'links', href: `${homeHref(server)}/account-links`, help: 'Help_Links' },
      { label: 'Logs_Title', icon: 'logs', href: `${homeHref(server)}/logs`, help: 'Help_Logs' },
      {
        label: 'Dev_Title',
        icon: 'code',
        href: `${homeHref(server)}/developer`,
        help: 'Help_Developer',
        ownerOnly: true,
      },
    ],
  },
];

/** Whether this person may open the page: the admin pages are for administrators, and the developer's for the bot's owner. */
export function mayOpen(pathname: string, administrator: boolean, botOwner: boolean) {
  const page = pathname.match(/\/servers\/[^/]+\/([^/]+)/)?.[1] ?? '';
  if (page === 'developer') return botOwner;
  return administrator || !adminPages.has(page);
}
const adminPages = new Set(['settings', 'activity', 'membership', 'roles', 'account-links', 'logs']);

/** The areas and pages this person may open. */
export const areasFor = (server: string, administrator: boolean, botOwner: boolean) =>
  areas(server)
    .filter((area) => administrator || area.key !== 'admin')
    .map((area) => ({ ...area, pages: area.pages.filter((page) => botOwner || !page.ownerOnly) }));
