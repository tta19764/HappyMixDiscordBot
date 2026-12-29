import { type ComponentType, useState } from 'react';
import { Fold, Note } from '@/admin/parts';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Badge, Bar, Button, Card } from '@/components/ui';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { AllItems } from './AllItems';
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
} from './event';
import { ItemSheet } from './ItemSheet';
import { Mine } from './Mine';
import { ShowItem } from './parts';
import { Souvenirs } from './Souvenirs';
import { Stages } from './Stages';
import { Team } from './Team';
import { cogTips } from './upgrades';
import { daysLeft, eventDates, eventState } from './when';

const pages: Record<Part, ComponentType<{ run: Run; onChange: (run: Run) => void }>> = {
  about: About,
  team: Team,
  mine: Mine,
  items: AllItems,
  souvenirs: Souvenirs,
  stages: Stages,
};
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
  const [path, setPath] = useState<string[]>([]);
  const Page = pages[run.part];
  return (
    <div className="page-in space-y-5">
      <fieldset
        aria-label={t('De_Parts')}
        className="flex min-w-0 gap-1 rounded-card border border-border bg-surface-2 p-1"
      >
        {parts.map(({ key, label, icon }) => (
          <button
            key={key}
            type="button"
            aria-pressed={run.part === key}
            onClick={() => setRun({ ...run, part: key })}
            className="icon-host flex min-h-14 min-w-0 flex-auto flex-col items-center justify-center gap-0.5 rounded-control px-0.5 text-caption font-medium text-text-muted transition-colors duration-120 hover:text-text aria-pressed:bg-sunken aria-pressed:text-text aria-pressed:ring-1 aria-pressed:ring-border-strong md:min-h-12 md:basis-0 md:text-small"
          >
            <Icon name={icon} className="size-5" />
            <span className="max-w-full truncate">{t(label)}</span>
          </button>
        ))}
      </fieldset>
      {run.part === 'about' && <Head />}
      <Now run={run} onChange={setRun} />
      <ShowItem value={(key) => setPath([...path, key])}>
        <div key={run.part} className="page-in">
          <Page run={run} onChange={setRun} />
        </div>
        <ItemSheet path={path} setPath={setPath} run={run} onChange={setRun} />
      </ShowItem>
      <Sources />
    </div>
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
    </Card>
  );
}

/** What matters in every part: whether the facts still hold, and the run one plays. */
function Now({ run, onChange }: { run: Run; onChange: (run: Run) => void }) {
  const t = useText();
  const { format } = useServer();
  const state = eventState();
  return (
    <>
      {(state === 'unsure' || state === 'over') && (
        <Note tone="warn">{state === 'over' ? t('De_OverNote') : t('De_Unsure', format.date(eventDates.checked))}</Note>
      )}
      {isStarted(run) && (
        <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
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
        </Card>
      )}
    </>
  );
}

function About() {
  const t = useText();
  const { format } = useServer();
  const [life, lifeMore, lifeMost] = rules.life;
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
                key={say(level.name, 'en')}
                className="grid gap-x-6 gap-y-2 px-4 py-3 md:grid-cols-[9rem_minmax(0,1fr)_12rem] md:items-center"
              >
                <strong className="font-semibold">{say(level.name, t.language)}</strong>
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
      <CogsTips />
      <section>
        <h3 className="text-heading font-semibold">{t('De_People')}</h3>
        <p className="mt-1 mb-3 max-w-prose text-small text-text-muted">
          {t('De_PeopleLead', say(levels.high, t.language))}
        </p>
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {people.map(({ key, name, choices }) => (
            <li key={key} className="flex">
              <Card className="w-full space-y-2 p-4">
                <strong className="block font-semibold">{say(name, t.language)}</strong>
                <p className="text-small text-text-muted">{peopleWords[key]?.[t.language]}</p>
                {choices.length > 0 && (
                  <ul className="space-y-1.5 border-t border-border pt-2 text-small">
                    {choices.map((choice) => (
                      <li key={say(choice.name, 'en')} className="flex flex-wrap justify-between gap-x-3">
                        <span>{say(choice.name, t.language)}</span>
                        <span className="text-text-muted tabular-nums">
                          {t('De_Won', format.number(choice.winRate))} · {t('De_Chosen', choice.share)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </li>
          ))}
        </ul>
      </section>
      <Card className="p-4">
        <h3 className="mb-3 font-semibold">{t('De_Rewards')}</h3>
        <ul className="grid gap-x-6 gap-y-2.5 md:grid-cols-2">
          {rewards.map((reward) => (
            <li key={reward.en} className="flex gap-3 text-text-muted">
              <Icon name="star" className="mt-0.5 size-4.5 shrink-0 text-c-amber" />
              {reward[t.language]}
            </li>
          ))}
        </ul>
      </Card>
    </div>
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
    <section>
      <h3 className="mb-3 text-heading font-semibold">{t('De_CogsTips')}</h3>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card className="p-4 sm:p-5">
          <ol className="space-y-2.5">
            {cogTips.map((tip, index) => (
              <li key={tip.en} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-mint-tint text-caption font-semibold text-mint">
                  {index + 1}
                </span>
                {tip[t.language]}
              </li>
            ))}
          </ol>
        </Card>
        <Card className="p-4 sm:p-5">
          <h4 className="mb-3 font-semibold">{t('De_Cogs')}</h4>
          <dl className="space-y-2">
            {earned.map(([key, value]) => (
              <div key={key} className="flex justify-between gap-4">
                <dt className="text-text-muted">{t(key)}</dt>
                <dd className="font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </section>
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
