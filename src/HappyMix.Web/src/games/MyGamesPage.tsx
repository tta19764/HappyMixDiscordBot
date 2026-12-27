import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { PageHead, Tabs } from '@/admin/parts';
import type { Season } from '@/features/seasons';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { AccountsTab } from './AccountsTab';
import { ListTab } from './ListTab';
import { MyStatsTab } from './MyStatsTab';
import { PlayTab } from './PlayTab';
import { type SteamOutcome, steamOutcomes } from './steam';

const tabs: [string | undefined, TextKey][] = [
  [undefined, 'Mg_List'],
  ['play', 'Mg_Play'],
  ['accounts', 'Mg_Accounts'],
  ['stats', 'Mg_Stats'],
];

/** One's own games: the list with marks, what one plays, game accounts and stats. */
export function MyGamesPage({
  tab,
  steam,
  season,
}: {
  tab: string | undefined;
  steam?: SteamOutcome;
  /** The FACEIT season of the Counter-Strike 2 stats. */
  season?: Season;
}) {
  const t = useText();
  const { server, queries } = useServer();
  const navigate = useNavigate();
  const games = useQuery(queries.myGames);
  const [open] = tabs.find(([key]) => key === tab) ?? [undefined];
  useEffect(() => {
    if (!steam) return;
    toast[steam === 'linked' ? 'success' : 'error'](t(steamOutcomes[steam]), { id: 'steam' });
    // Said once: not again after a reload.
    void navigate({
      to: '/servers/$serverId/my-games/{-$tab}',
      params: { serverId: server.id, tab: 'accounts' },
      replace: true,
    });
  }, [steam, t, navigate, server.id]);
  return (
    <>
      <PageHead title={t('Games_Title')} lead={t('Mg_Lead')} />
      <Tabs
        label={t('Games_Title')}
        page="my-games"
        open={open}
        search={season ? `?season=${season}` : ''}
        items={tabs.map(([key, label]) => ({
          key,
          label: t(label),
          count: key ? undefined : games.data?.games.length,
        }))}
      />
      {open === 'play' ? (
        <PlayTab />
      ) : open === 'accounts' ? (
        <AccountsTab />
      ) : open === 'stats' ? (
        <MyStatsTab season={season} />
      ) : (
        <ListTab />
      )}
    </>
  );
}
