import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import type { PhasmophobiaGuide } from '@/api/generated';
import { type Notes, noNotes } from '@/features/fit';
import type { TextKey } from '@/lib/textKey';
import { visit } from '../pictures';
import { useServer, useText } from '../server';
import { Badge, Button, Loaded, Txt } from '../ui';
import { Finder } from './Finder';
import { Ghosts } from './Ghosts';
import { Maps } from './Maps';
import { Fold } from './parts';

/** The marks of this contract; a look at a map or another screen doesn't lose them. */
let kept = noNotes;

/** Reads the marks each time it opens, as another screen may have changed them. */
function Search({ guide }: { guide: PhasmophobiaGuide }) {
  const [notes, setNotes] = useState(kept);
  const note = (next: Notes) => {
    kept = next;
    setNotes(next);
  };
  return <Finder guide={guide} notes={notes} setNotes={note} />;
}

export function Phasmophobia({
  tab,
  map,
  onMap,
}: {
  tab: string | undefined;
  map: string | undefined;
  onMap: (map: string) => void;
}) {
  const { queries, server } = useServer();
  const guide = useQuery(queries.phasmophobia);
  return (
    <>
      {tab === 'maps' ? (
        <Maps map={map} onMap={onMap} />
      ) : (
        <Loaded query={guide}>
          {(data) =>
            tab === 'ghosts' ? <Ghosts ghosts={data.ghosts} evidence={data.evidence} /> : <Search guide={data} />
          }
        </Loaded>
      )}
      {server.administrator && !(tab === 'maps' && map) && <DataReport />}
    </>
  );
}

const parts: Record<string, TextKey> = { ghosts: 'Ph_Ghosts', maps: 'Ph_Maps' };

/** For administrators: whether the game was patched after the facts were last compared with the wiki. */
function DataReport() {
  const t = useText();
  const { queries, format } = useServer();
  const { data } = useQuery(queries.phasmoData);
  if (!data) return null;
  const { patch } = data;
  const state = (needsCheck: boolean) => (
    <Badge tone={needsCheck ? 'warn' : 'good'}>{t(needsCheck ? 'Ph_DataCheck' : 'Ph_DataFine')}</Badge>
  );
  const old = data.checks.some((check) => check.needsCheck);
  return (
    <Fold title={t(old ? 'Ph_DataOld' : 'Ph_DataOk')} hint={t('Ph_DataAdmins')} aside={state(old)}>
      <Txt tone="muted">{t('Ph_DataHelp')}</Txt>
      {data.checks.map(({ check, needsCheck }) => (
        <View key={check.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Txt>{t(parts[check.id] ?? 'Ph_Evidence')}</Txt>
            <Txt size="small" tone="muted">
              {t('Ph_DataChecked', format.date(check.checkedOn), check.gameVersion ?? t('Ph_DataNoVersion'))}
            </Txt>
          </View>
          {state(needsCheck)}
        </View>
      ))}
      {patch ? (
        <Button icon="external" onPress={() => visit(patch.url)}>
          {t('Ph_DataPatch', patch.title, format.date(patch.date))}
        </Button>
      ) : (
        <Txt size="small" tone="muted">
          {t('Ph_DataNoPatch')}
        </Txt>
      )}
    </Fold>
  );
}
