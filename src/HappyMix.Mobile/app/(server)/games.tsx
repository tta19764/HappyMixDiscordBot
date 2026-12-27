import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { type CardChoice, readCards } from '@/features/battlegrounds';
import { type FeatureGame, featureGames, tabsFor } from '@/features/games';
import { readSeason, type Season } from '@/features/seasons';
import { Battlegrounds } from '../../src/features/BattlegroundsTab';
import { Crew } from '../../src/features/barotrauma/Crew';
import { Mods } from '../../src/features/barotrauma/Mods';
import { Wiki } from '../../src/features/barotrauma/Wiki';
import { DotaMeta } from '../../src/features/DotaMeta';
import { EventTab } from '../../src/features/dota-event/EventTab';
import { FaceitTab } from '../../src/features/FaceitTab';
import { HeroCombos } from '../../src/features/HeroCombos';
import { LineupChannels } from '../../src/features/lineups/LineupChannels';
import { Lineups } from '../../src/features/lineups/Lineups';
import { Mastery } from '../../src/features/Mastery';
import { MetaPosting } from '../../src/features/MetaPosting';
import { Phasmophobia } from '../../src/features/Phasmophobia';
import { ServerStats } from '../../src/features/ServerStats';
import { PhasmoTabs } from '../../src/features/Signs';
import { GamePicture } from '../../src/pictures';
import { useServer, useText } from '../../src/server';
import { BackButton, Button, Card, Screen, Segments, Txt } from '../../src/ui';

/** What the queries of these pages start with, for pulling down. */
const fresh = [
  'game-stats',
  'dota-meta',
  'meta-posts',
  'lineups',
  'phasmophobia-data',
  'faceit',
  'battlegrounds',
  'barotrauma',
];

/** Every game with pages of its own, or one of them. */
export default function GamesScreen() {
  const params = useLocalSearchParams<{ game?: string; tab?: string; map?: string; season?: string }>();
  const { game: key, tab, map, season } = params;
  const { queries } = useServer();
  const cache = useQueryClient();
  const game = featureGames.find((item) => item.key === key);
  return (
    <Screen
      onRefresh={() => Promise.all(fresh.map((part) => cache.invalidateQueries({ queryKey: [...queries.key, part] })))}
    >
      <BackButton
        to={
          game && map && game.key === 'phasmophobia'
            ? { pathname: '/games', params: { game: game.key, tab: 'maps' } }
            : game
              ? '/games'
              : '/more'
        }
      />
      {game ? (
        <Game
          key={`${game.key}-${tab}-${map}-${season}`}
          game={game}
          asked={tab}
          wanted={map}
          from={readSeason(season)}
          cards={readCards(params)}
        />
      ) : (
        <Games />
      )}
    </Screen>
  );
}

function useTabs() {
  const { server } = useServer();
  return (game: FeatureGame) => tabsFor(game, server.administrator);
}

function Games() {
  const t = useText();
  const tabsOf = useTabs();
  return (
    <>
      <Txt size="title">{t('Features_Title')}</Txt>
      <Txt tone="muted">{t('Gf_Lead')}</Txt>
      {featureGames.map((game) => (
        <Card key={game.key} style={{ gap: 12 }}>
          <GamePicture url={game.picture} appId={game.appId} width="100%" />
          <View style={{ gap: 4 }}>
            <Txt size="heading">{game.name}</Txt>
            <Txt size="small" tone="muted">
              {t(game.lead)}
            </Txt>
          </View>
          {tabsOf(game).map((tab) => (
            <Button
              key={tab.label}
              icon={tab.icon}
              onPress={() =>
                router.push({ pathname: '/games', params: { game: game.key, ...(tab.key && { tab: tab.key }) } })
              }
            >
              {t(tab.label)}
            </Button>
          ))}
        </Card>
      ))}
    </>
  );
}

function Game({
  game,
  asked,
  wanted,
  from,
  cards,
}: {
  game: FeatureGame;
  asked?: string;
  wanted?: string;
  /** The FACEIT season a link asks for. */
  from?: Season;
  /** What a link looks for among the Battlegrounds cards. */
  cards: CardChoice;
}) {
  const t = useText();
  const tabs = useTabs()(game);
  const [tab, setTab] = useState(asked);
  const [map, setMap] = useState(wanted);
  const [season, setSeason] = useState(from);
  const open = tabs.find((item) => item.key === tab)?.key;
  return (
    <>
      <Txt size="title">{game.name}</Txt>
      <Txt tone="muted">{t(game.lead)}</Txt>
      {game.key === 'phasmophobia' ? (
        <PhasmoTabs
          tabs={tabs}
          open={open}
          onChange={(key) => {
            // From one map its own tab leads back to all of them.
            if (wanted) router.replace({ pathname: '/games', params: { game: game.key, ...(key && { tab: key }) } });
            else setTab(key);
          }}
        />
      ) : (
        <Segments
          value={open ?? ''}
          onChange={(key) => setTab(key || undefined)}
          options={tabs.map(({ key, label }) => ({ value: key ?? '', label: t(label) }))}
        />
      )}
      {game.key === 'phasmophobia' ? (
        <Phasmophobia
          tab={open}
          map={wanted}
          // A screen of its own, so going back leads to the list.
          onMap={(id) => router.push({ pathname: '/games', params: { game: game.key, tab: 'maps', map: id } })}
        />
      ) : game.key === 'battlegrounds' ? (
        <Battlegrounds tab={open} asked={cards} />
      ) : game.key === 'barotrauma' ? (
        open === 'mods' ? (
          <Mods />
        ) : open === 'wiki' ? (
          <Wiki />
        ) : (
          <Crew />
        )
      ) : open === 'meta' ? (
        <DotaMeta />
      ) : open === 'combos' ? (
        <HeroCombos />
      ) : open === 'event' ? (
        <EventTab />
      ) : open === 'posting' ? (
        <MetaPosting />
      ) : open === 'faceit' ? (
        <FaceitTab season={season} onSeason={setSeason} />
      ) : open === 'lineups' || open === 'positions' ? (
        <Lineups view={open} map={map} onMap={setMap} onLineups={() => setTab('lineups')} />
      ) : open === 'channels' ? (
        <LineupChannels />
      ) : open === 'mastery' ? (
        <Mastery />
      ) : (
        game.stats && <ServerStats game={game.stats} season={season} onSeason={setSeason} />
      )}
    </>
  );
}
