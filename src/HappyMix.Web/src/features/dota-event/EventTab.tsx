import { useState } from 'react';
import { Fold, Note } from '@/admin/parts';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Badge, Bar, Button, Card } from '@/components/ui';
import { useText } from '@/lib/useText';
import { Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Builds } from './Builds';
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
} from './event';
import { Stages } from './Stages';
import { daysLeft, eventDates, eventState } from './when';

const parts = ['about', 'stages', 'builds'] as const satisfies readonly Part[];
const partNames = { about: 'De_About', stages: 'De_Stages', builds: 'De_Builds' } as const;
const tones = { soon: 'info', running: 'good', unsure: 'warn', over: 'plain', gone: 'plain' } as const;

/** The run lives in this browser, so it is still there after the match was found. */
function useRun() {
  const [run, setRun] = useState(() => {
    try {
      return readRun(localStorage.getItem(runKept));
    } catch {
      return readRun(null);
    }
  });
  const change = (next: Run) => {
    setRun(next);
    try {
      localStorage.setItem(runKept, JSON.stringify(next));
    } catch {
      // Without storage it lasts until the page closes.
    }
  };
  return [run, change] as const;
}

/** The guide of the Dota 2 event that runs now. */
export default function EventTab() {
  const t = useText();
  const [run, setRun] = useRun();
  return (
    <div className="page-in space-y-5">
      <Head run={run} onChange={setRun} />
      <Segments
        fill
        label={t('De_Parts')}
        value={run.part}
        options={parts.map((part) => ({ value: part, label: t(partNames[part]) }))}
        onChange={(part) => setRun({ ...run, part })}
      />
      <div key={run.part} className="page-in">
        {run.part === 'stages' ? (
          <Stages run={run} onChange={setRun} />
        ) : run.part === 'builds' ? (
          <Builds run={run} onChange={setRun} />
        ) : (
          <About />
        )}
      </div>
      <Sources />
    </div>
  );
}

function Head({ run, onChange }: { run: Run; onChange: (run: Run) => void }) {
  const t = useText();
  const { format } = useServer();
  const state = eventState();
  const left = daysLeft();
  const { starts, ends, checked } = eventDates;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 p-4 sm:p-5">
        <img src={emblem} alt="" className="size-20 shrink-0 object-contain sm:size-28" />
        <div className="min-w-0 flex-1 basis-48 space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h2 className="text-heading font-semibold">{eventName[t.language]}</h2>
            {state !== 'gone' && <Badge tone={tones[state]}>{t(`De_State_${state}`)}</Badge>}
          </div>
          <p className="text-small text-text-muted">
            {mode[t.language]}
            {' · '}
            {ends
              ? t('De_Until', format.date(starts), format.date(ends))
              : `${t('De_Since', format.date(starts))} · ${t('De_NoEnd')}`}
            {state === 'running' && left !== null && ` · ${t.count('De_DaysLeft', left)}`}
          </p>
          <p className="max-w-prose text-text-muted">{lead[t.language]}</p>
        </div>
      </div>
      {(state === 'unsure' || state === 'over') && (
        <div className="px-4 pb-4 sm:px-5">
          <Note tone="warn">{state === 'over' ? t('De_OverNote') : t('De_Unsure', format.date(checked))}</Note>
        </div>
      )}
      {isStarted(run) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1 basis-40 space-y-1.5">
            <p className="flex justify-between gap-3 text-small">
              <span className="font-medium">{t('De_Run')}</span>
              <span className="text-text-muted tabular-nums">{t('De_RunOf', run.done.length, stages.length)}</span>
            </p>
            <Bar tone="good" value={run.done.length / stages.length} />
          </div>
          <Button onClick={() => onChange(newRun(run))}>
            <Icon name="refresh" />
            {t('De_NewRun')}
          </Button>
        </div>
      )}
    </Card>
  );
}

function About() {
  const t = useText();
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
    <div className="space-y-8">
      <section>
        <h3 className="mb-3 text-heading font-semibold">{t('De_HowToWin')}</h3>
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {basics.map(({ icon, title, text }, index) => (
            <li key={icon} className="flex">
              <Card className="icon-host flex w-full gap-3 p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-control bg-mint-tint text-mint">
                  <Icon name={icon as IconName} />
                </span>
                <span className="min-w-0">
                  <strong className="block font-semibold">
                    {index + 1}. {title[t.language]}
                  </strong>
                  <span className="mt-1 block text-small text-text-muted">{text[t.language]}</span>
                </span>
              </Card>
            </li>
          ))}
          <li className="flex">
            <Card className="w-full bg-surface-2 p-4">
              <strong className="block font-semibold">{t('De_Lives')}</strong>
              <span className="mt-1 block text-small text-text-muted">
                {t('De_LivesText', rules.respawns, life ?? 0, lifeMore ?? 0, lifeMost ?? 0)}
              </span>
            </Card>
          </li>
        </ol>
      </section>
      <section>
        <h3 className="text-heading font-semibold">{t('De_Levels')}</h3>
        <p className="mt-1 mb-3 text-small text-text-muted">{t('De_LevelsLead', format.number(runs))}</p>
        <Card>
          <ol className="divide-y divide-border">
            {difficulties.map((level, index) => (
              <li
                key={level.name}
                className="grid gap-x-6 gap-y-2 px-4 py-3 md:grid-cols-[9rem_minmax(0,1fr)_12rem] md:items-center"
              >
                <strong className="font-semibold">{level.name}</strong>
                <span className="text-small text-text-muted max-md:order-last">
                  {difficultyWords[index]?.[t.language]}
                </span>
                <span className="space-y-1.5">
                  <span className="block text-small tabular-nums md:text-right">
                    {t('De_Won', format.number(level.winRate))}
                  </span>
                  <Bar value={level.winRate / 100} tone="good" />
                </span>
              </li>
            ))}
          </ol>
        </Card>
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-4">
          <h3 className="mb-3 font-semibold">{t('De_Rewards')}</h3>
          <ul className="space-y-2.5">
            {rewards.map((reward) => (
              <li key={reward.en} className="flex gap-3 text-text-muted">
                <Icon name="star" className="mt-0.5 size-4.5 shrink-0 text-c-amber" />
                {reward[t.language]}
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-4">
          <h3 className="mb-3 font-semibold">{t('De_Cogs')}</h3>
          <dl className="space-y-2">
            {cogs.map(([key, value]) => (
              <div key={key} className="flex justify-between gap-4">
                <dt className="text-text-muted">{t(key)}</dt>
                <dd className="font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </div>
  );
}

function Sources() {
  const t = useText();
  const { format } = useServer();
  return (
    <Fold title={t('De_From_Title')}>
      <p className="max-w-prose text-text-muted">{t('De_Sources', format.number(runs), format.date(read))}</p>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        {eventSources.map(({ name, url }) => (
          <li key={url}>
            <a href={url} target="_blank" rel="noreferrer" className="text-brand-text underline">
              {name}
            </a>
          </li>
        ))}
      </ul>
    </Fold>
  );
}
