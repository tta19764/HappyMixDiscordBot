import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Button, Card, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Field, inputClass } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import {
  firstRun,
  heroes,
  heroOf,
  isFor,
  item,
  items,
  mostGrown,
  type Run,
  say,
  souvenirs,
  topLevel,
  withBought,
  withSouvenir,
} from './event';
import { ItemPicture, SouvenirPicture } from './parts';
import { groups, rounded, type Sums, sumsOf } from './sums';
import { cogsFor, spentOn } from './upgrades';

interface Props {
  run: Run;
  onChange: (run: Run) => void;
}

/** Adds up what a hero has with the level, upgrades, items and souvenirs of the run. */
export function Mine({ run, onChange }: Props) {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card className="min-w-0 space-y-5 p-4 sm:p-5">
        <WhoIs run={run} onChange={onChange} />
        <Bought run={run} onChange={onChange} />
        <Taken run={run} onChange={onChange} />
      </Card>
      <Result run={run} />
    </div>
  );
}

function WhoIs({ run, onChange }: Props) {
  const t = useText();
  const { format } = useServer();
  const spent = spentOn(run.points);
  return (
    <>
      <Field label={t('De_Hero')}>
        <select
          value={run.hero}
          onChange={(event) => onChange({ ...run, hero: event.target.value })}
          className={inputClass}
        >
          {heroes.map(({ key, name }) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      <label className="block text-small font-medium">
        {t('De_HeroLevel', run.heroLevel)}
        <input
          type="range"
          min={1}
          max={topLevel}
          value={run.heroLevel}
          onChange={(event) => onChange({ ...run, heroLevel: Number(event.target.value) })}
          className="block min-h-10 w-full accent-brand"
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>
          <span className="block text-small font-medium">{t('De_MyUpgrades')}</span>
          <span className="text-text-muted tabular-nums">
            {t.count('De_Points', spent)} · {t.count('De_Price', cogsFor(spent), format.number(cogsFor(spent)))}
          </span>
        </p>
        <Button onClick={() => onChange({ ...run, part: 'cogs' })}>{t('De_Change')}</Button>
      </div>
    </>
  );
}

function Bought({ run, onChange }: Props) {
  const t = useText();
  const bought = run.bought[run.hero] ?? [];
  const shown = [...new Set([...heroOf(run.hero)[run.level].items.map((one) => one.item), ...bought])];
  return (
    <section>
      <h3 className="text-small font-medium">{t('De_MyItems')}</h3>
      <p className="mb-2 text-caption text-text-subtle">{t('De_MyItemsLead')}</p>
      <ul className="flex flex-wrap gap-2">
        {shown.map((key) => (
          <li key={key}>
            <button
              type="button"
              aria-pressed={bought.includes(key)}
              onClick={() => onChange(withBought(run, key))}
              className="flex min-h-11 items-center gap-2 rounded-control border border-border px-2 text-left text-small transition-colors duration-120 hover:border-border-hover aria-pressed:border-transparent aria-pressed:bg-mint-tint"
            >
              <ItemPicture item={key} />
              {say(item(key).name, t.language)}
            </button>
          </li>
        ))}
      </ul>
      <Add
        label={t('De_OtherItem')}
        options={Object.entries(items)
          .filter(([key]) => !shown.includes(key))
          .map(([key, { name }]) => ({ key, name: say(name, t.language) }))}
        onAdd={(key) => onChange(withBought(run, key))}
      />
    </section>
  );
}

function Taken({ run, onChange }: Props) {
  const t = useText();
  const own = souvenirs.filter(({ key }) => run.souvenirs.includes(key));
  return (
    <section>
      <h3 className="mb-2 text-small font-medium">{t('De_MySouvenirs')}</h3>
      <ul className="space-y-2">
        {own.map((one) => {
          const name = say(one.name, t.language);
          const times = run.grown[one.key] ?? 0;
          const grow = (by: number) => onChange({ ...run, grown: { ...run.grown, [one.key]: times + by } });
          return (
            <li key={one.key} className="flex flex-wrap items-center gap-3 rounded-control bg-surface-2 p-2">
              <SouvenirPicture souvenir={one} />
              <span className="min-w-0 flex-1 text-small font-medium">{name}</span>
              {one.grows && (
                <span className="order-last flex w-full items-center justify-between gap-2 text-small text-text-muted">
                  {t('De_Times')}
                  <span className="flex items-center gap-2 tabular-nums">
                    <IconButton label={`${t('De_Fewer')}: ${name}`} disabled={times === 0} onClick={() => grow(-1)}>
                      <Icon name="minus" />
                    </IconButton>
                    <span className="w-6 text-center font-semibold text-text">{times}</span>
                    <IconButton
                      label={`${t('De_MoreOf')}: ${name}`}
                      disabled={times >= mostGrown}
                      onClick={() => grow(1)}
                    >
                      <Icon name="plus" />
                    </IconButton>
                  </span>
                </span>
              )}
              <IconButton
                label={t('De_TeamRemove', name)}
                className="border-transparent"
                onClick={() => onChange(withSouvenir(run, one.key))}
              >
                <Icon name="close" />
              </IconButton>
            </li>
          );
        })}
      </ul>
      <Add
        label={t('De_AddSouvenir')}
        options={souvenirs
          .filter((one) => !run.souvenirs.includes(one.key) && isFor(one, run.hero))
          .map(({ key, name }) => ({ key, name: say(name, t.language) }))}
        onAdd={(key) => onChange(withSouvenir(run, key))}
      />
    </section>
  );
}

/** A list to choose from that goes back to its name. */
function Add({
  label,
  options,
  onAdd,
}: {
  label: string;
  options: { key: string; name: string }[];
  onAdd: (key: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value=""
      onChange={(event) => event.target.value && onAdd(event.target.value)}
      className={cn(inputClass, 'mt-2')}
    >
      <option value="">{label}…</option>
      {options
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(({ key, name }) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
    </select>
  );
}

function Result({ run }: { run: Run }) {
  const t = useText();
  const { format } = useServer();
  const [open, setOpen] = useState(false);
  const now = sumsOf(run);
  const bare = sumsOf({ ...firstRun, hero: run.hero, heroLevel: run.heroLevel });
  const silent = souvenirs.filter(({ key, adds, grows }) => run.souvenirs.includes(key) && !adds && !grows);
  const more = (key: keyof Sums) => rounded(key, now[key]) - rounded(key, bare[key]);
  return (
    <Card className="min-w-0 lg:sticky lg:top-4">
      <div className="p-4 sm:p-5">
        <h3 className="text-heading font-semibold">{t('De_Result')}</h3>
        <p className="mt-1 text-small text-text-muted">{t('De_ResultLead')}</p>
      </div>
      <div className="grid border-t border-border sm:grid-cols-2">
        {groups.map(({ label, lines }) => (
          <section key={label} className="border-b border-border p-4 sm:odd:border-r">
            <h4 className="mb-2 font-semibold">{t(label)}</h4>
            <dl className="space-y-1.5 text-small">
              {lines.map(([key, name, unit = '']) => (
                <div key={key} className="flex justify-between gap-3">
                  <dt className="text-text-muted">{t(name)}</dt>
                  <dd className="text-right font-medium whitespace-nowrap tabular-nums">
                    {format.number(rounded(key, now[key]))}
                    {unit}
                    {Math.abs(more(key)) >= 0.05 && (
                      <span className={cn('ml-1.5 text-caption', more(key) > 0 ? 'text-mint' : 'text-warn')}>
                        {more(key) > 0 ? '+' : '−'}
                        {format.number(Math.round(Math.abs(more(key)) * 10) / 10)}
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      {silent.length > 0 && (
        <div className="p-4 text-small">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="min-h-10 font-medium hover:text-text max-md:min-h-11"
          >
            {t('De_NotCounted')}: {silent.length}
          </button>
          {open && (
            <ul className="mt-1 space-y-2">
              {silent.map((one) => (
                <li key={one.key}>
                  <strong className="font-medium">{say(one.name, t.language)}.</strong>{' '}
                  <span className="text-text-muted">{one.text[t.language]}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
