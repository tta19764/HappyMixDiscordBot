import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { IconName } from '@/components/icons';
import {
  basics,
  difficulties,
  difficultyWords,
  emblem,
  eventName,
  eventSources,
  isStarted,
  lead,
  mode,
  newRun,
  type Part,
  type Run,
  read,
  readRun,
  rewards,
  rules,
  runKept,
  runs,
  stages,
} from '@/features/dota-event/event';
import { daysLeft, eventDates, eventState } from '@/features/dota-event/when';
import { useServer, useText } from '../../server';
import { storage } from '../../storage';
import { useColors } from '../../theme';
import { Badge, Bar, Button, Card, Icon, Rows, Segments, Txt } from '../../ui';
import { Fold, SourceLink } from '../parts';
import { Builds } from './Builds';
import { Stages } from './Stages';

const parts = ['about', 'stages', 'builds'] as const satisfies readonly Part[];
const partNames = { about: 'De_About', stages: 'De_Stages', builds: 'De_Builds' } as const;
const tones = { soon: 'info', running: 'good', unsure: 'warn', over: 'plain', gone: 'plain' } as const;

/** The run lives on this phone, so it is still there after the app was closed. */
function useRun() {
  const [run, setRun] = useState<Run>();
  useEffect(() => {
    let here = true;
    storage
      .get(runKept)
      .catch(() => null)
      .then((kept) => here && setRun(readRun(kept)));
    return () => {
      here = false;
    };
  }, []);
  const change = (next: Run) => {
    setRun(next);
    // Without storage it lasts until the page closes.
    storage.set(runKept, JSON.stringify(next)).catch(() => undefined);
  };
  return [run, change] as const;
}

/** The guide of the Dota 2 event that runs now. */
export function EventTab() {
  const t = useText();
  const [run, setRun] = useRun();
  if (!run) return null;
  return (
    <>
      <Head run={run} onChange={setRun} />
      <Segments
        value={run.part}
        options={parts.map((part) => ({ value: part, label: t(partNames[part]) }))}
        onChange={(part) => setRun({ ...run, part })}
      />
      {run.part === 'stages' ? (
        <Stages run={run} onChange={setRun} />
      ) : run.part === 'builds' ? (
        <Builds run={run} onChange={setRun} />
      ) : (
        <About />
      )}
      <Sources />
    </>
  );
}

function Head({ run, onChange }: { run: Run; onChange: (run: Run) => void }) {
  const t = useText();
  const { format } = useServer();
  const state = eventState();
  const left = daysLeft();
  const { starts, ends, checked } = eventDates;
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <Image source={{ uri: emblem }} contentFit="contain" accessible={false} style={{ width: 72, height: 72 }} />
        <View style={{ flex: 1, gap: 6 }}>
          <Txt size="heading">{eventName[t.language]}</Txt>
          {state !== 'gone' && <Badge tone={tones[state]}>{t(`De_State_${state}`)}</Badge>}
        </View>
      </View>
      <Txt size="small" tone="muted">
        {mode[t.language]}
        {' · '}
        {ends
          ? t('De_Until', format.date(starts), format.date(ends))
          : `${t('De_Since', format.date(starts))} · ${t('De_NoEnd')}`}
        {state === 'running' && left !== null ? ` · ${t.count('De_DaysLeft', left)}` : ''}
      </Txt>
      <Txt tone="muted">{lead[t.language]}</Txt>
      {(state === 'unsure' || state === 'over') && (
        <Txt tone="warn">{state === 'over' ? t('De_OverNote') : t('De_Unsure', format.date(checked))}</Txt>
      )}
      {isStarted(run) && (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Txt size="small" bold>
              {t('De_Run')}
            </Txt>
            <Txt size="small" tone="muted">
              {t('De_RunOf', run.done.length, stages.length)}
            </Txt>
          </View>
          <Bar good value={run.done.length / stages.length} />
          <Button icon="refresh" onPress={() => onChange(newRun(run))}>
            {t('De_NewRun')}
          </Button>
        </View>
      )}
    </Card>
  );
}

function About() {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const [form, , first] = rules.cogs;
  const [life, lifeMore, lifeMost] = rules.life;
  const cogs = [
    ['De_CogsForm', `+${form}`],
    ['De_CogsStar', '+1'],
    ['De_CogsFirst', `+${first}`],
    ['De_CogsLevel', `+${rules.cogsMore[0]}%`],
    ['De_CogsParty', `+${rules.cogsMore[1]}%`],
  ] as const;
  return (
    <>
      <Txt size="heading">{t('De_HowToWin')}</Txt>
      <Rows>
        {basics.map(({ icon, title, text }, index) => (
          <View key={icon} style={{ flexDirection: 'row', gap: 12, padding: 14 }}>
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 8,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.mintTint,
              }}
            >
              <Icon name={icon as IconName} color={colors.mint} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Txt bold>
                {index + 1}. {title[t.language]}
              </Txt>
              <Txt size="small" tone="muted">
                {text[t.language]}
              </Txt>
            </View>
          </View>
        ))}
        <View style={{ padding: 14, gap: 3 }}>
          <Txt bold>{t('De_Lives')}</Txt>
          <Txt size="small" tone="muted">
            {t('De_LivesText', rules.respawns, life ?? 0, lifeMore ?? 0, lifeMost ?? 0)}
          </Txt>
        </View>
      </Rows>
      <View style={{ gap: 4 }}>
        <Txt size="heading">{t('De_Levels')}</Txt>
        <Txt size="small" tone="muted">
          {t('De_LevelsLead', format.number(runs))}
        </Txt>
      </View>
      <Rows>
        {difficulties.map((level, index) => (
          <View key={level.name} style={{ padding: 14, gap: 7 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <Txt bold>{level.name}</Txt>
              <Txt size="small">{t('De_Won', format.number(level.winRate))}</Txt>
            </View>
            <Bar good value={level.winRate / 100} />
            <Txt size="small" tone="muted">
              {difficultyWords[index]?.[t.language]}
            </Txt>
          </View>
        ))}
      </Rows>
      <Card style={{ gap: 10 }}>
        <Txt bold>{t('De_Rewards')}</Txt>
        {rewards.map((reward) => (
          <View key={reward.en} style={{ flexDirection: 'row', gap: 10 }}>
            <Icon name="star" size={18} color={colors.warn} />
            <Txt tone="muted" style={{ flex: 1 }}>
              {reward[t.language]}
            </Txt>
          </View>
        ))}
      </Card>
      <Card style={{ gap: 10 }}>
        <Txt bold>{t('De_Cogs')}</Txt>
        {cogs.map(([key, value]) => (
          <View key={key} style={{ flexDirection: 'row', gap: 12 }}>
            <Txt tone="muted" style={{ flex: 1 }}>
              {t(key)}
            </Txt>
            <Txt bold>{value}</Txt>
          </View>
        ))}
      </Card>
    </>
  );
}

function Sources() {
  const t = useText();
  const { format } = useServer();
  return (
    <Fold title={t('De_From_Title')}>
      <Txt tone="muted">{t('De_Sources', format.number(runs), format.date(read))}</Txt>
      {eventSources.map(({ url }) => (
        <SourceLink key={url} url={url} />
      ))}
    </Fold>
  );
}
