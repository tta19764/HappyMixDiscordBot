import { type ReactNode, useState } from 'react';
import type { WikiPlant } from '@/api/generated';
import { Badge, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import {
  bandText,
  boxes,
  firstPlace,
  type Lack,
  lights,
  type Place,
  sorted,
  stripOf,
  waterEvery,
  waterings,
} from './garden';
import { type Found, type Key, keyOf, type Wiki } from './wiki';
import { pictureOf } from './wikiIcons';
import { Fact, Links, Numbers, Picture, Steps, useWords } from './wikiParts';

interface Props {
  wiki: Wiki;
  show: (key: Key) => void;
}

/** What grows on board: choose the place, see the plants; then how to look after them. */
export function Garden({ found, wiki, show }: Props & { found: Found }) {
  const { t, say, word } = useWords();
  const [place, setPlace] = useState(firstPlace);
  const { fit, others } = sorted(found.plants, place);
  const choice = <Name extends keyof Place>(name: Name, label: string, options: readonly Place[Name][]) => (
    <Choice label={label}>
      <Segments
        fill
        label={label}
        value={place[name]}
        options={options.map((value) => ({ value, label: word(`Gd_${value}`) }))}
        onChange={(value) => setPlace({ ...place, [name]: value })}
      />
    </Choice>
  );
  return (
    <div className="space-y-6">
      {found.plants.length > 0 && (
        <>
          <Card className="space-y-4 p-4">
            <div>
              <h2 className="text-heading font-semibold">{t('Baro_WGd_Where')}</h2>
              <p className="mt-1 text-small text-text-muted">{t('Baro_WGd_Lead')}</p>
            </div>
            <div className="grid gap-x-6 gap-y-3 lg:grid-cols-[1.2fr_1.4fr_0.7fr]">
              {choice('water', t('Baro_WGd_Water'), waterings)}
              {choice('light', t('Baro_WGd_Light'), lights)}
              {place.water !== 'hydroponic' && choice('box', t('Baro_WGd_Box'), boxes)}
            </div>
          </Card>
          <section aria-label={t('Baro_WGd_Fits')} className="space-y-3">
            <Heading count={fit.length}>{t('Baro_WGd_Fits')}</Heading>
            {fit.length === 0 && <p className="text-text-muted">{t('Baro_WGd_Nothing')}</p>}
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {fit.map((plant) => (
                <li key={plant.id} className="flex">
                  <Plant plant={plant} place={place} wiki={wiki} show={show} />
                </li>
              ))}
            </ul>
            {fit.length > 0 && <p className="text-caption text-text-subtle">{t('Baro_WGd_Note')}</p>}
          </section>
          {others.length > 0 && (
            <section aria-label={t('Baro_WGd_Others')} className="space-y-3">
              <Heading count={others.length}>{t('Baro_WGd_Others')}</Heading>
              <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {others.map(({ plant, lacks }) => (
                  <li key={plant.id}>
                    <Other id={plant.id} lacks={lacks} wiki={wiki} show={show} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      <div className="gap-4 lg:columns-2">
        {found.garden.map(({ id, name, items, steps }) => (
          <Card key={id} className="mb-4 break-inside-avoid space-y-4 p-4">
            <h2 className="text-heading font-semibold">{say(name)}</h2>
            <Steps of={steps} />
            {items.length > 0 && (
              <Fact label={t('Baro_WTake')}>
                <Links kind="item" ids={items} wiki={wiki} show={show} />
              </Fact>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}

const Choice = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0 space-y-1.5">
    <p className="text-small font-medium">{label}</p>
    {children}
  </div>
);

const Heading = ({ count, children }: { count: number; children: ReactNode }) => (
  <h2 className="flex items-baseline gap-2 text-heading font-semibold">
    {children}
    <span className="text-small font-normal text-text-muted tabular-nums">{count}</span>
  </h2>
);

function Plant({ plant, place, wiki, show }: Props & { plant: WikiPlant; place: Place }) {
  const { t, say } = useWords();
  const item = wiki.item(plant.id);
  const every = waterEvery(plant, place);
  if (!item) return null;
  return (
    <Card className="flex w-full flex-col gap-3 p-4">
      <button
        type="button"
        onClick={() => show(keyOf('item', plant.id))}
        className="flex min-h-11 items-center gap-3 text-left font-semibold underline-offset-4 hover:underline"
      >
        <Picture of={pictureOf(wiki, 'item', plant.id)} className="size-11" />
        <span className="min-w-0 flex-1">{say(item.name)}</span>
        {item.dlc && <Badge tone="info">{t('Baro_WDlc')}</Badge>}
      </button>
      <p className="text-small text-text-muted">{say(plant.text)}</p>
      {every !== null && (
        <p>
          <Badge tone="warn">{t('Baro_WGd_Often', every)}</Badge>
        </p>
      )}
      <Growing plant={plant} wiki={wiki} show={show} />
    </Card>
  );
}

function Other({ id, lacks, wiki, show }: Props & { id: string; lacks: Lack[] }) {
  const { say, word } = useWords();
  const item = wiki.item(id);
  return (
    item && (
      <button
        type="button"
        onClick={() => show(keyOf('item', id))}
        className="flex min-h-14 w-full items-center gap-3 rounded-control border border-border px-3 py-2 text-left hover:border-border-hover hover:bg-hover"
      >
        <Picture of={pictureOf(wiki, 'item', id)} className="size-8 opacity-60" />
        <span className="min-w-0 flex-1">
          <span className="block text-small font-medium">{say(item.name)}</span>
          <span className="block text-caption text-text-muted">
            {lacks.map((lack) => word(`Gd_No_${lack}`)).join(', ')}
          </span>
        </span>
      </button>
    )
  );
}

/** What a plant needs, how fast it grows and what it gives. */
export function Growing({ plant, wiki, show }: Props & { plant: WikiPlant }) {
  const { t, word } = useWords();
  const { format } = useServer();
  const { water, feed, light, first, full, perHour, waterLasts, feedLasts, breathes, salt, fruits } = plant;
  const [good, bad] = fruits;
  return (
    <div className="space-y-3">
      <dl className="space-y-1.5">
        {(
          [
            ['Water', water, '%', 'bg-c-sky'],
            ['Feed', feed, '%', 'bg-c-amber'],
            ['Light', light, '', 'bg-c-violet'],
          ] as const
        ).map(([name, band, unit, color]) => {
          const { start, width } = stripOf(band);
          return (
            <div key={name} className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-3 text-small">
              <dt className="text-text-muted">{word(`Gd_${name}`)}</dt>
              <dd aria-hidden="true" className="relative h-2 overflow-hidden rounded-full bg-sunken">
                <span
                  className={cn('absolute inset-y-0 rounded-full', color)}
                  style={{ left: `${start}%`, width: `${width}%` }}
                />
              </dd>
              <dd className="text-right font-medium tabular-nums">{bandText(band, unit, t)}</dd>
            </div>
          );
        })}
      </dl>
      <Numbers
        rows={[
          [t('Baro_WGd_First'), format.played(first)],
          [t('Baro_WGd_Full'), format.played(full)],
          [t('Baro_WGd_Hour'), format.number(perHour, 1)],
          // The thirsty ones stand under water all the time.
          ...(waterLasts >= 1 ? [[t('Baro_WGd_WaterLasts'), format.played(waterLasts)] as [string, ReactNode]] : []),
          [t('Baro_WGd_FeedLasts'), format.played(feedLasts)],
          [t('Baro_WGd_Salt'), word(`Gd_Salt_${salt}`)],
          ...(breathes > 1 ? [[t('Baro_WGd_Air'), breathes] as [string, ReactNode]] : []),
        ]}
      />
      <Fact label={t('Baro_WGd_Gives')}>
        <Links kind="item" ids={fruits.map(({ item }) => item)} wiki={wiki} show={show} />
        {good && bad && <p className="text-caption text-text-muted">{t('Baro_WGd_Good', good.best, good.worst)}</p>}
      </Fact>
    </div>
  );
}
