import { Image } from 'expo-image';
import { type ComponentType, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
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
  levels,
  mode,
  newRun,
  type Part,
  parts,
  people,
  peopleWords,
  type Run,
  read,
  readRun,
  rewards,
  rules,
  runKept,
  runs,
  say,
  stages,
} from '@/features/dota-event/event';
import { cogTips } from '@/features/dota-event/upgrades';
import { daysLeft, eventDates, eventState } from '@/features/dota-event/when';
import { useServer, useText } from '../../server';
import { storage } from '../../storage';
import { useColors } from '../../theme';
import { Badge, Bar, Button, Card, Icon, Rows, Txt } from '../../ui';
import { Fold, SourceLink } from '../parts';
import { AllItems } from './AllItems';
import { ItemSheet } from './ItemSheet';
import { Mine } from './Mine';
import { type Props, ShowItem } from './parts';
import { Souvenirs } from './Souvenirs';
import { Stages } from './Stages';
import { Team } from './Team';

const pages: Record<Part, ComponentType<Props>> = {
  about: About,
  team: Team,
  mine: Mine,
  items: AllItems,
  souvenirs: Souvenirs,
  stages: Stages,
};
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
  const [run, setRun] = useRun();
  const [path, setPath] = useState<string[]>([]);
  if (!run) return null;
  const Page = pages[run.part];
  return (
    <>
      <Parts run={run} onChange={setRun} />
      {run.part === 'about' && <Head />}
      <Now run={run} onChange={setRun} />
      <ShowItem value={(key) => setPath([...path, key])}>
        <Page run={run} onChange={setRun} />
        <ItemSheet path={path} setPath={setPath} run={run} onChange={setRun} />
      </ShowItem>
      <Sources />
    </>
  );
}

/** All parts at once, in one row. */
function Parts({ run, onChange }: Props) {
  const t = useText();
  const colors = useColors();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 3, marginHorizontal: -6 }}>
      {parts.map(({ key, label, icon }) => {
        const selected = run.part === key;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange({ ...run, part: key })}
            style={{
              flexGrow: 1,
              paddingHorizontal: 2,
              minHeight: 58,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: selected ? colors.borderStrong : colors.border,
              backgroundColor: selected ? colors.surface2 : 'transparent',
            }}
          >
            <Icon name={icon} size={20} color={selected ? colors.text : colors.muted} />
            <Txt size="caption" tone={selected ? 'text' : 'muted'} bold={selected} lines={1}>
              {t(label)}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** What the event is and how long it lasts. */
function Head() {
  const t = useText();
  const { format } = useServer();
  const state = eventState();
  const left = daysLeft();
  const { starts, ends } = eventDates;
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
    </Card>
  );
}

/** What matters in every part: whether the facts still hold, and the run one plays. */
function Now({ run, onChange }: Props) {
  const t = useText();
  const { format } = useServer();
  const state = eventState();
  return (
    <>
      {(state === 'unsure' || state === 'over') && (
        <Txt tone="warn">{state === 'over' ? t('De_OverNote') : t('De_Unsure', format.date(eventDates.checked))}</Txt>
      )}
      {isStarted(run) && (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ flex: 1, gap: 8 }}>
            <Txt size="small" bold>
              {t('De_RunOf', run.done.length, stages.length)}
            </Txt>
            <Bar good value={run.done.length / stages.length} />
          </View>
          <Button icon="refresh" onPress={() => onChange(newRun(run))}>
            {t('De_NewRun')}
          </Button>
        </Card>
      )}
    </>
  );
}

function About() {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const [life, lifeMore, lifeMost] = rules.life;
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
          <View key={say(level.name, 'en')} style={{ padding: 14, gap: 7 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <Txt bold>{say(level.name, t.language)}</Txt>
              <Txt size="small">{t('De_Won', format.number(level.winRate))}</Txt>
            </View>
            <Bar good value={level.winRate / 100} />
            <Txt size="small" tone="muted">
              {difficultyWords[index]?.[t.language]}
            </Txt>
          </View>
        ))}
      </Rows>
      <CogsTips />
      <View style={{ gap: 4 }}>
        <Txt size="heading">{t('De_People')}</Txt>
        <Txt size="small" tone="muted">
          {t('De_PeopleLead', say(levels.high, t.language))}
        </Txt>
      </View>
      <Rows>
        {people.map(({ key, name, choices }) => (
          <View key={key} style={{ padding: 14, gap: 6 }}>
            <Txt bold>{say(name, t.language)}</Txt>
            <Txt size="small" tone="muted">
              {peopleWords[key]?.[t.language]}
            </Txt>
            {choices.map((choice) => (
              <View key={say(choice.name, 'en')}>
                <Txt size="small">{say(choice.name, t.language)}</Txt>
                <Txt size="caption" tone="muted">
                  {t('De_Won', format.number(choice.winRate))} · {t('De_Chosen', choice.share)}
                </Txt>
              </View>
            ))}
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
    </>
  );
}

/** Where Cogs come from and what to spend them on. */
function CogsTips() {
  const t = useText();
  const [form, , first] = rules.cogs;
  const earned = [
    ['De_CogsForm', `+${form}`],
    ['De_CogsStar', '+1'],
    ['De_CogsFirst', `+${first}`],
    ['De_CogsLevel', `+${rules.cogsMore[0]}%`],
    ['De_CogsParty', `+${rules.cogsMore[1]}%`],
  ] as const;
  return (
    <>
      <Txt size="heading">{t('De_CogsTips')}</Txt>
      <Card style={{ gap: 10 }}>
        {cogTips.map((tip, index) => (
          <View key={tip.en} style={{ flexDirection: 'row', gap: 10 }}>
            <Txt bold tone="mint">
              {String(index + 1)}
            </Txt>
            <Txt style={{ flex: 1 }}>{tip[t.language]}</Txt>
          </View>
        ))}
      </Card>
      <Card style={{ gap: 10 }}>
        <Txt bold>{t('De_Cogs')}</Txt>
        {earned.map(([key, value]) => (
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
