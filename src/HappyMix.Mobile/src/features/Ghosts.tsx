import { useState } from 'react';
import { View } from 'react-native';
import type { Ghost, GhostEntry, GhostFact } from '@/api/generated';
import { evidenceLook, mechanicKinds } from '@/features/names';
import { useText } from '../server';
import { Badge, Button, Card, Empty, Facts, Input, Sheet, Txt } from '../ui';
import { Evidence } from './Evidence';
import { Dots, Fold, SourceLink } from './parts';

/** Every ghost with how to tell it apart. */
export function Ghosts({ ghosts }: { ghosts: GhostEntry[] }) {
  const t = useText();
  const [text, setText] = useState('');
  const [open, setOpen] = useState<Ghost>();
  const wanted = text.trim().toLocaleLowerCase();
  const found = ghosts.filter(
    ({ ghost }) =>
      ghost.name.toLocaleLowerCase().includes(wanted) ||
      ghost.evidence.some((id) => t(evidenceLook(id).label).toLocaleLowerCase().includes(wanted)),
  );
  return (
    <>
      <Input label={t('Ph_Search')} value={text} onChangeText={setText} />
      {found.length === 0 && <Empty title={t('Ph_NoGhosts')} />}
      {found.map(({ ghost }) => (
        <Card key={ghost.id} style={{ gap: 12 }}>
          <Txt size="heading">{ghost.name}</Txt>
          <EvidenceList ghost={ghost} />
          <Dots texts={ghost.clues.slice(0, 3)} />
          <Facts
            facts={[
              [t('Ph_Hunts'), ghost.huntThreshold.value],
              [t('Ph_Speed'), ghost.speed.base],
            ]}
          />
          <Button onPress={() => setOpen(ghost)}>{t('Ph_Details')}</Button>
        </Card>
      ))}
      <GhostSheet ghost={open} close={() => setOpen(undefined)} />
    </>
  );
}

function EvidenceList({ ghost }: { ghost: Ghost }) {
  const t = useText();
  return (
    <View style={{ gap: 6 }}>
      {ghost.evidence.map((id) => (
        <Evidence key={id} id={id} note={ghost.forcedEvidence.includes(id) ? t('Ph_Always') : undefined} />
      ))}
      {ghost.extraEvidence.map(({ evidence }) => (
        <Evidence key={evidence} id={evidence} note={t('Ph_Fake')} />
      ))}
    </View>
  );
}

/** Everything known about one ghost. */
export function GhostSheet({ ghost, close }: { ghost: Ghost | undefined; close: () => void }) {
  const t = useText();
  // The last ghost stays while the panel slides away.
  const [last, setLast] = useState(ghost);
  if (ghost && ghost !== last) setLast(ghost);
  const shown = ghost ?? last;
  return (
    <Sheet open={ghost !== undefined} close={close} title={shown?.name ?? ''}>
      {shown && (
        <>
          <Txt tone="muted">{shown.summary}</Txt>
          <EvidenceList ghost={shown} />
          <Line label={t('Ph_Hunts')} value={shown.huntThreshold.value} note={shown.huntThreshold.notes} />
          <Line label={t('Ph_Speed')} value={shown.speed.base} />
          <Line label={t('Ph_Strength')} value={shown.strength} />
          <Line label={t('Ph_Weakness')} value={shown.weakness} />
          <Texts title={t('Ph_HowToTell')} texts={[...shown.clues, ...shown.detection]} />
          <Known title={t('Ph_SpeedChanges')} facts={shown.speed.conditional} />
          <Known title={t('Ph_Abilities')} facts={shown.abilities} />
          <Known title={t('Ph_HuntBehaviour')} facts={shown.hunt} />
          <Known title={t('Ph_Events')} facts={shown.events} />
          <Known title={t('Ph_Notes')} facts={shown.notes} />
          <Texts title={t('Ph_Unverified')} texts={shown.unverified} />
          <Fold title={t('Ph_KindsTitle')}>
            {Object.values(mechanicKinds).map(([label, help, tone]) => (
              <View key={label} style={{ gap: 4 }}>
                <Badge tone={tone}>{t(label)}</Badge>
                <Txt size="small" tone="muted">
                  {t(help)}
                </Txt>
              </View>
            ))}
          </Fold>
          <Txt size="caption" tone="subtle">
            {t('Ph_Verified', shown.verifiedVersion)}
          </Txt>
          {shown.sources.map((url) => (
            <SourceLink key={url} url={url} />
          ))}
          <Button onPress={close}>{t('Close')}</Button>
        </>
      )}
    </Sheet>
  );
}

const Line = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <View>
    <Txt size="small" tone="subtle">
      {label}
    </Txt>
    <Txt>{value}</Txt>
    {note ? (
      <Txt size="small" tone="muted">
        {note}
      </Txt>
    ) : null}
  </View>
);

const Texts = ({ title, texts }: { title: string; texts: string[] }) =>
  texts.length > 0 && (
    <View style={{ gap: 8 }}>
      <Txt bold>{title}</Txt>
      <Dots texts={texts} />
    </View>
  );

function Known({ title, facts }: { title: string; facts: GhostFact[] }) {
  const t = useText();
  if (facts.length === 0) return null;
  return (
    <View style={{ gap: 10 }}>
      <Txt bold>{title}</Txt>
      {facts.map(({ text, kind }) => (
        <View key={text} style={{ gap: 4 }}>
          <Badge tone={mechanicKinds[kind][2]}>{t(mechanicKinds[kind][0])}</Badge>
          <Txt size="small" tone="muted">
            {text}
          </Txt>
        </View>
      ))}
    </View>
  );
}
