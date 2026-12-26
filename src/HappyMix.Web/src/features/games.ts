import type { StatsGame } from '@/api/generated';
import type { IconName } from '@/components/icons';
import type { TextKey } from '@/lib/textKey';

export interface GameTab {
  /** Its part of the address; the first tab has none. */
  key?: string;
  label: TextKey;
  icon: IconName;
  admin?: boolean;
}

export interface FeatureGame {
  key: string;
  name: string;
  lead: TextKey;
  appId: string | null;
  picture: string | null;
  stats?: StatsGame;
  tabs: GameTab[];
}

/** The games with pages of their own. */
export const featureGames: FeatureGame[] = [
  {
    key: 'dota-2',
    name: 'Dota 2',
    lead: 'Gf_DotaLead',
    appId: '570',
    picture: null,
    stats: 'dota2',
    tabs: [
      { label: 'Gf_ServerStats', icon: 'stats' },
      { key: 'meta', label: 'Meta_Tab', icon: 'trophy' },
      { key: 'combos', label: 'Cb_Tab', icon: 'groups' },
      { key: 'posting', label: 'Meta_Posting', icon: 'bell', admin: true },
    ],
  },
  {
    key: 'cs2',
    name: 'Counter-Strike 2',
    lead: 'Gf_CsLead',
    appId: '730',
    picture: null,
    stats: 'cs2',
    tabs: [
      { label: 'Gf_ServerStats', icon: 'stats' },
      { key: 'faceit', label: 'Fc_Tab', icon: 'trophy' },
      { key: 'lineups', label: 'Ln_Lineups', icon: 'lineup' },
      { key: 'positions', label: 'Ln_Spots', icon: 'map' },
      { key: 'channels', label: 'Ln_Channels', icon: 'bell', admin: true },
    ],
  },
  {
    key: 'league-of-legends',
    name: 'League of Legends',
    lead: 'Gf_LolLead',
    appId: null,
    picture: 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Ahri_0.jpg',
    stats: 'lol',
    tabs: [
      { label: 'Gf_ServerStats', icon: 'stats' },
      { key: 'mastery', label: 'Gf_Mastery', icon: 'star' },
    ],
  },
  {
    key: 'phasmophobia',
    name: 'Phasmophobia',
    lead: 'Gf_PhasmoLead',
    appId: '739630',
    picture: null,
    tabs: [
      { label: 'Ph_Finder', icon: 'search' },
      { key: 'ghosts', label: 'Ph_Ghosts', icon: 'ghost' },
      { key: 'maps', label: 'Ph_Maps', icon: 'map' },
    ],
  },
  {
    key: 'barotrauma',
    name: 'Barotrauma',
    lead: 'Baro_Lead',
    appId: '602960',
    picture: null,
    tabs: [
      { label: 'Baro_Crew', icon: 'groups' },
      { key: 'mods', label: 'Baro_Mods', icon: 'crate' },
      { key: 'wiki', label: 'Baro_Wiki', icon: 'search' },
    ],
  },
];
