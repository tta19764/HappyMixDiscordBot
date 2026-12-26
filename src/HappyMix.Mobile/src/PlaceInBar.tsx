import type { ComponentType } from 'react';
import AccountLinks from '../app/(server)/account-links';
import Accounts from '../app/(server)/accounts';
import Activity from '../app/(server)/activity';
import Anime from '../app/(server)/anime';
import Calendar from '../app/(server)/calendar';
import Clips from '../app/(server)/clips';
import Coins from '../app/(server)/coins';
import Developer from '../app/(server)/developer';
import Esports from '../app/(server)/esports';
import Events from '../app/(server)/events';
import Games from '../app/(server)/games';
import Groups from '../app/(server)/groups';
import Hours from '../app/(server)/hours';
import Inventory from '../app/(server)/inventory';
import Leaderboard from '../app/(server)/leaderboard';
import Logs from '../app/(server)/logs';
import Me from '../app/(server)/me';
import Membership from '../app/(server)/membership';
import MyGames from '../app/(server)/my-games';
import News from '../app/(server)/news';
import Parcels from '../app/(server)/parcels';
import People from '../app/(server)/people';
import Places from '../app/(server)/places';
import Roles from '../app/(server)/roles';
import Settings from '../app/(server)/settings';
import Soundpad from '../app/(server)/soundpad';
import Streaks from '../app/(server)/streaks';
import Votes from '../app/(server)/votes';
import { useBar } from './bar';
import { PageKey } from './Scene';
import { InBar, Screen } from './ui';

/** The screens that can be in the bar, by the end of their address on the site. */
const screens: Record<string, ComponentType> = {
  events: Events,
  votes: Votes,
  availability: Hours,
  groups: Groups,
  games: Games,
  esports: Esports,
  news: News,
  clips: Clips,
  people: People,
  leaderboard: Leaderboard,
  coins: Coins,
  soundpad: Soundpad,
  me: Me,
  'my-games': MyGames,
  inventory: Inventory,
  streaks: Streaks,
  'me/accounts': () => <Accounts first="discord" />,
  calendar: Calendar,
  anime: Anime,
  places: Places,
  parcels: Parcels,
  settings: Settings,
  activity: Activity,
  membership: Membership,
  roles: Roles,
  'account-links': AccountLinks,
  logs: Logs,
  developer: Developer,
};

/** The page that this person has in one place of the bar. */
export function PlaceInBar({ place }: { place: number }) {
  const { pages, ready } = useBar();
  const key = pages[place]?.key ?? '';
  const Page = screens[key];
  if (!ready || !Page) return <Screen>{null}</Screen>;
  return (
    <InBar value={true}>
      <PageKey value={key}>
        <Page key={key} />
      </PageKey>
    </InBar>
  );
}
