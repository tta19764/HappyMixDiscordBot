import { lazy, Suspense, useState } from 'react';
import { PageHead, Tabs } from '@/admin/parts';
import { AppLink } from '@/components/AppLink';
import { Icon } from '@/components/Icon';
import { Card, LinkButton, Skeleton } from '@/components/ui';
import { GamePicture } from '@/games/GamePicture';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { Battlegrounds } from './BattlegroundsTab';
import { CrewTab } from './barotrauma/CrewTab';
import { ModsTab } from './barotrauma/ModsTab';
import type { CardChoice } from './battlegrounds';
import { DotaMeta } from './DotaMeta';
import { FaceitTab } from './FaceitTab';
import { type FeatureGame, featureGames, tabsFor } from './games';
import { HeroCombos } from './HeroCombos';
import { LineupChannels } from './lineups/LineupChannels';
import { Lineups } from './lineups/Lineups';
import { Mastery } from './Mastery';
import { MetaPosting } from './MetaPosting';
import { Phasmophobia, PhasmoTabs } from './Phasmophobia';
import { ServerStats } from './ServerStats';
import type { Season } from './seasons';

// The wiki brings its pictures along, so only those who open it load it.
const WikiTab = lazy(() => import('./barotrauma/WikiTab'));
// The guide's facts are large too, and go when the event does.
const EventTab = lazy(() => import('./dota-event/EventTab'));

/** Every game with pages of its own, or one of them. */
export function GamesPage({
  game: key,
  tab,
  map,
  part,
  spot,
  season,
  cards,
}: {
  game: string | undefined;
  tab: string | undefined;
  /** The map of the lineups or of Phasmophobia, kept in the address. */
  map: string | undefined;
  /** Which version of a Phasmophobia map. */
  part: string | undefined;
  spot: string | undefined;
  /** The FACEIT season of the Counter-Strike 2 stats. */
  season: Season | undefined;
  /** What is looked for among the Battlegrounds cards. */
  cards: CardChoice;
}) {
  const game = featureGames.find((item) => item.key === key);
  return game ? (
    <Game key={game.key} game={game} tab={tab} map={map} part={part} spot={spot} season={season} cards={cards} />
  ) : (
    <Games />
  );
}

function useTabs() {
  const { server } = useServer();
  return (game: FeatureGame) => tabsFor(game, server.administrator);
}

function Games() {
  const t = useText();
  const { server } = useServer();
  const tabsOf = useTabs();
  return (
    <>
      <PageHead title={t('Features_Title')} lead={t('Gf_Lead')} />
      <ul className="page-in grid grid-cols-1 gap-4 sm:auto-rows-fr sm:grid-cols-2 2xl:grid-cols-4">
        {featureGames.map((game) => (
          <li key={game.key} className="flex min-w-0">
            <Card className="flex w-full min-w-0 flex-col overflow-hidden">
              <GamePicture url={game.picture} appId={game.appId} className="w-full" />
              <div className="flex flex-1 flex-col gap-3 p-4">
                <h2 className="text-heading font-semibold">{game.name}</h2>
                <p className="text-small text-text-muted">{t(game.lead)}</p>
                <ul className="mt-auto space-y-2 pt-1">
                  {tabsOf(game).map((tab) => (
                    <li key={tab.label}>
                      <AppLink
                        href={`/app/servers/${server.id}/games/${game.key}${tab.key ? `/${tab.key}` : ''}`}
                        className="icon-host flex min-h-11 items-center gap-3 rounded-control border border-border-strong px-3 font-medium transition-colors duration-120 hover:border-border-hover hover:bg-hover"
                      >
                        <Icon name={tab.icon} />
                        <span className="flex-1">{t(tab.label)}</span>
                        <Icon name="next" className="text-text-subtle" />
                      </AppLink>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}

function Game({
  game,
  tab,
  map,
  part,
  spot,
  season,
  cards,
}: {
  game: FeatureGame;
  tab: string | undefined;
  map: string | undefined;
  part: string | undefined;
  spot: string | undefined;
  season: Season | undefined;
  cards: CardChoice;
}) {
  const t = useText();
  const { server } = useServer();
  const tabs = useTabs()(game);
  const open = tabs.find((item) => item.key === tab)?.key;
  // The lineups change the address without it, and the way back to the stats still leads to the same season.
  const [kept, setKept] = useState(season);
  if (season && season !== kept) setKept(season);
  const search = Object.entries({ map, season: game.key === 'cs2' ? kept : undefined }).filter(([, value]) => value);
  return (
    <>
      <PageHead
        title={game.name}
        lead={t(game.lead)}
        aside={
          <LinkButton href={`/app/servers/${server.id}/games`}>
            <Icon name="games" />
            {t('Gf_All')}
          </LinkButton>
        }
      />
      {game.key === 'phasmophobia' ? (
        <PhasmoTabs tabs={tabs} open={open} />
      ) : (
        <Tabs
          label={game.name}
          page={`games/${game.key}`}
          open={open}
          search={search.length > 0 ? `?${search.map((pair) => pair.join('=')).join('&')}` : ''}
          items={tabs.map(({ key, label }) => ({ key, label: t(label) }))}
        />
      )}
      {game.key === 'phasmophobia' ? (
        <Phasmophobia tab={open} map={map} part={part} />
      ) : game.key === 'battlegrounds' ? (
        <Battlegrounds tab={open} choice={cards} />
      ) : game.key === 'barotrauma' ? (
        open === 'mods' ? (
          <ModsTab />
        ) : open === 'wiki' ? (
          <Suspense fallback={<Skeleton className="h-96" />}>
            <WikiTab />
          </Suspense>
        ) : (
          <CrewTab />
        )
      ) : open === 'meta' ? (
        <DotaMeta />
      ) : open === 'combos' ? (
        <HeroCombos />
      ) : open === 'event' ? (
        <Suspense fallback={<Skeleton className="h-96" />}>
          <EventTab />
        </Suspense>
      ) : open === 'posting' ? (
        <MetaPosting />
      ) : open === 'faceit' ? (
        <FaceitTab season={season} />
      ) : open === 'lineups' || open === 'positions' ? (
        <Lineups map={map} spot={spot} view={open} />
      ) : open === 'channels' ? (
        <LineupChannels />
      ) : open === 'mastery' ? (
        <Mastery />
      ) : (
        game.stats && <ServerStats game={game.stats} season={season} />
      )}
    </>
  );
}
