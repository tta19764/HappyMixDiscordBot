import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { createLineupChannel, type LineupChannelsPage, saveLineupChannels, scanLineupChannels } from '@/api/generated';
import { useChange } from '../../changes';
import { Select } from '../../pickers';
import { useServer, useText } from '../../server';
import { Badge, Button, Facts, Loaded, Section, Txt } from '../../ui';
import { parts } from './Lineups';

/** For administrators: which Discord channel holds the videos of which map. */
export function LineupChannels() {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.lineupChannels)}>
      {(page) => (
        <>
          <Channels key={JSON.stringify(page.maps)} page={page} />
          <Reading page={page} />
        </>
      )}
    </Loaded>
  );
}

function Channels({ page }: { page: LineupChannelsPage }) {
  const t = useText();
  const { server, queries } = useServer();
  const { data } = useQuery(queries.lineups);
  const [maps, setMaps] = useState(page.maps);
  const path = { guildId: server.id };
  const changed = page.guessed || JSON.stringify(maps) !== JSON.stringify(page.maps);
  const save = useChange({
    parts,
    send: () => saveLineupChannels({ path, body: { maps }, throwOnError: true }),
    done: () => t('Ln_ChannelsSaved'),
  });
  const create = useChange<string>({
    parts,
    send: (map) => createLineupChannel({ path: { ...path, map }, throwOnError: true }),
    done: () => t('Gf_PostChannelMade'),
  });
  const nameOf = (id: string) => data?.maps.find((map) => map.id === id)?.name ?? id;
  return (
    <Section title={t('Ln_Channels')}>
      <Txt tone="muted">{t('Ln_ChannelsHelp')}</Txt>
      {page.guessed && <Txt tone="warn">{t('Ln_Guessed')}</Txt>}
      {maps.map(({ map, channelId }) => (
        <View key={map} style={{ gap: 6 }}>
          <Txt bold>{nameOf(map)}</Txt>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Select
              label={nameOf(map)}
              value={channelId ?? ''}
              onChange={(id) => setMaps(maps.map((item) => (item.map === map ? { map, channelId: id || null } : item)))}
              options={[
                { value: '', label: t('Ln_NoChannel') },
                ...page.channels.map((channel) => ({ value: channel.id, label: `#${channel.name}` })),
              ]}
            />
            {channelId === null && (
              // Making one saves it at once, so other changes are saved first.
              <Button icon="plus" busy={create.isPending} disabled={changed} onPress={() => create.mutate(map)}>
                {t('Ln_Create')}
              </Button>
            )}
          </View>
        </View>
      ))}
      <Button kind="primary" busy={save.isPending} disabled={!changed} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
    </Section>
  );
}

function Reading({ page: { scan, maps, guessed } }: { page: LineupChannelsPage }) {
  const t = useText();
  const { server, format } = useServer();
  const start = useChange({
    parts,
    send: () => scanLineupChannels({ path: { guildId: server.id }, throwOnError: true }),
    done: () => t('Ln_ScanStarted'),
  });
  const none = guessed || maps.every(({ channelId }) => channelId === null);
  return (
    <Section title={t('Ln_Scan')} aside={scan?.running && <Badge tone="info">{t('Ln_ScanRunning')}</Badge>}>
      <Txt tone="muted">{t(none ? 'Ln_ScanNeedsChannels' : 'Ln_ScanHelp')}</Txt>
      {scan && (
        <>
          <Txt size="small" tone="subtle">
            {t('Ln_ScanAt', format.ago(scan.startedAt))}
          </Txt>
          <Facts
            facts={[
              [t('Ln_ScanLinks'), format.number(scan.links)],
              [t('Ln_ScanNew'), format.number(scan.added)],
              [t('Ln_ScanDead'), format.number(scan.dead)],
            ]}
          />
          {scan.error && <Txt tone="warn">{scan.error}</Txt>}
        </>
      )}
      <Button icon="search" busy={scan?.running || start.isPending} disabled={none} onPress={() => start.mutate()}>
        {t('Ln_ScanStart')}
      </Button>
    </Section>
  );
}
