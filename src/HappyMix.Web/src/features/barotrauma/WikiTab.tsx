import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';
import type { WikiAdvice, WikiData, WikiItem, WikiJob, WikiText } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Effect } from '@/looks/Dressed';
import { Check, Empty, inputClass, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import creatures from './creatures.webp?url';
import { sceneOf } from './crew';
import items from './items.webp?url';
import submarines from './submarines.webp?url';
import { planParts, planSize, type VaultPlan, vaults } from './vaults';
import {
  countOf,
  type EntryKind,
  type Found,
  type ItemKind,
  jobOf,
  type Key,
  keyOf,
  kinds,
  openWiki,
  type Part,
  parts,
  partWith,
  search,
  sourcesOf,
  type Wiki,
  type WikiFilter,
} from './wiki';
import {
  iconCredits,
  partIcons,
  pathOf,
  pictureOf,
  sheets,
  type WikiIcon,
  type WikiPicture,
  type WikiTone,
} from './wikiIcons';

const nothing: WikiFilter = { find: '', kind: 'all', dlc: false };

/** Jobs, items, illnesses, creatures and submarines of the game, all linked to each other. */
export default function WikiTab() {
  const { queries } = useServer();
  const query = useQuery(queries.barotraumaWiki);
  return (
    <Loaded query={query} skeleton="h-96">
      {(data) => <Pages data={data} />}
    </Loaded>
  );
}

const useWords = () => {
  const t = useText();
  return {
    t,
    say: (text: WikiText) => text[t.language],
    /** The game's words come from the server as parts of a key. */
    word: (key: string) => t(`Baro_W${key}` as TextKey),
  };
};

const inks: Record<WikiTone, string> = {
  mint: 'text-c-mint',
  coral: 'text-c-coral',
  slate: 'text-c-slate',
  sky: 'text-c-sky',
  amber: 'text-c-amber',
  violet: 'text-c-violet',
  pink: 'text-c-pink',
};

/** Only decoration: the name is always next to it. */
const Drawing = ({ icon, className }: { icon: WikiIcon; className?: string }) => (
  <svg viewBox="0 0 512 512" aria-hidden="true" className={cn('shrink-0 fill-current', className)}>
    <path d={pathOf(icon)} />
  </svg>
);

/** Loaded when the first picture of theirs is shown. */
const files = { item: items, creature: creatures, submarine: submarines };
/** Many creatures are dark, so they swim in lighter water, in both looks. */
const water = 'bg-linear-to-b from-[#6b98a6] to-[#2f5a6b]';
const isWide = ({ cell }: WikiPicture) => cell !== undefined && cell.sheet !== 'item';

/** Items, creatures and submarines as they are in the game, anything else drawn in its color. */
function Picture({ of: { icon, tone, cell }, className }: { of: WikiPicture; className?: string }) {
  if (!cell) return <Drawing icon={icon} className={cn(inks[tone], className)} />;
  const { columns, rows, ratio } = sheets[cell.sheet];
  return (
    <span
      aria-hidden="true"
      data-game-picture={cell.sheet}
      className={cn('block shrink-0', className)}
      style={{
        aspectRatio: ratio,
        backgroundImage: `url("${files[cell.sheet]}")`,
        backgroundSize: `${columns * 100}% ${rows * 100}%`,
        backgroundPosition: `${(cell.column / (columns - 1)) * 100}% ${(cell.row / (rows - 1)) * 100}%`,
      }}
    />
  );
}

/** The large picture on the page of one thing. */
function Banner({ of }: { of: WikiPicture }) {
  if (isWide(of))
    return (
      <div className={cn('overflow-hidden rounded-card', water)}>
        <Picture of={of} className="w-full" />
      </div>
    );
  return (
    <div
      aria-hidden="true"
      className={cn(
        'relative flex h-36 items-center justify-center overflow-hidden rounded-card',
        of.cell ? 'bg-current/25' : 'bg-current/10',
        inks[of.tone],
      )}
    >
      <Drawing icon={of.icon} className="absolute -right-10 -bottom-20 size-64 -rotate-12 opacity-10" />
      <Picture of={of} className={of.cell ? 'size-28' : 'size-24'} />
    </div>
  );
}

function Pages({ data }: { data: WikiData }) {
  const { t, word } = useWords();
  const { format } = useServer();
  const wiki = useMemo(() => openWiki(data), [data]);
  const [filter, setFilter] = useState(nothing);
  const [wanted, setWanted] = useState<Part>('jobs');
  const [path, setPath] = useState<Key[]>([]);
  const found = useMemo(() => search(data, filter), [data, filter]);
  const part = partWith(found, wanted);
  const show = (key: Key) => setPath([...path, key]);
  return (
    <div className="space-y-5">
      <p className="max-w-prose text-text-muted">{t('Baro_WLead')}</p>
      {!filter.dlc && filter.find === '' && (
        <Card className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
          <div className="min-w-0 flex-1 basis-80">
            <h2 className="font-semibold">{t('Baro_WDlcTitle')}</h2>
            <p className="mt-1 max-w-prose text-small text-text-muted">{t('Baro_WDlcText')}</p>
          </div>
          <Button onClick={() => setFilter({ ...filter, dlc: true })}>{t('Baro_WDlcShow')}</Button>
        </Card>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label={t('Baro_WFind')}
          placeholder={t('Baro_WFind')}
          value={filter.find}
          onChange={(event) => setFilter({ ...filter, find: event.target.value })}
          className={cn(inputClass, 'md:w-72')}
        />
        {part === 'items' && (
          <select
            aria-label={t('Baro_WKind')}
            value={filter.kind}
            onChange={(event) => setFilter({ ...filter, kind: event.target.value as ItemKind })}
            className={cn(inputClass, 'md:w-56')}
          >
            {(['all', ...kinds] as const).map((kind) => (
              <option key={kind} value={kind}>
                {word(`Kind_${kind}`)}
              </option>
            ))}
          </select>
        )}
        <Check
          label={t('Baro_WDlcOnly')}
          checked={filter.dlc}
          onChange={(event) => setFilter({ ...filter, dlc: event.target.checked })}
        />
      </div>
      <Segments
        label={t('Baro_WPart')}
        value={part}
        options={parts.map((value) => ({
          value,
          label: (
            <>
              <Drawing icon={partIcons[value]} className="size-4" />
              {word(`Part_${value}`)}{' '}
              <span className="text-caption text-text-subtle">{format.number(countOf(found, value))}</span>
            </>
          ),
        }))}
        onChange={setWanted}
        className="max-w-full overflow-x-auto"
      />
      {countOf(found, part) === 0 ? (
        <Empty title={t('Baro_WNone')} />
      ) : part === 'jobs' ? (
        filter.find.trim() ? (
          <Grid>
            {found.talents.map(({ id }) => (
              <Talent key={id} id={id} wiki={wiki} show={show} place />
            ))}
          </Grid>
        ) : (
          <Jobs wiki={wiki} show={show} />
        )
      ) : part === 'ruins' ? (
        <Ruins found={found} wiki={wiki} show={show} />
      ) : (
        <List key={part + filter.kind + filter.dlc + filter.find} part={part} found={found} wiki={wiki} show={show} />
      )}
      <p className="border-t border-border pt-4 text-caption text-text-subtle">
        {t('Baro_WSource', data.game, data.dlc)}. {t('Baro_WCredit')}
        <br />
        {t('Baro_WIcons', iconCredits.authors)}{' '}
        <a href={iconCredits.site} target="_blank" rel="noreferrer" className="underline underline-offset-2">
          {iconCredits.site}
        </a>
        ,{' '}
        <a href={iconCredits.license} target="_blank" rel="noreferrer" className="underline underline-offset-2">
          CC BY 3.0
        </a>
        .
      </p>
      <Entry wiki={wiki} path={path} setPath={setPath} />
    </div>
  );
}

const Grid = ({ children }: { children: ReactNode }) => (
  <ul className="grid gap-3 sm:auto-rows-fr sm:grid-cols-2 xl:grid-cols-3">{children}</ul>
);

const tile =
  'flex h-full w-full min-w-0 flex-col gap-1.5 rounded-card border border-border bg-surface p-3.5 text-left transition-colors duration-120 hover:border-border-hover';

function Tile({
  onClick,
  picture,
  title,
  dlc,
  children,
}: {
  onClick: () => void;
  picture: WikiPicture;
  title: string;
  dlc?: boolean;
  children?: ReactNode;
}) {
  const t = useText();
  const wide = isWide(picture);
  return (
    <li className="min-w-0">
      <button type="button" onClick={onClick} className={tile}>
        {wide && (
          <span className={cn('mb-1 block w-full overflow-hidden rounded-control', water)}>
            <Picture of={picture} className="w-full" />
          </span>
        )}
        <span className="flex w-full items-center gap-2.5">
          {!wide && (
            <span
              className={cn(
                'grid size-10 shrink-0 place-items-center rounded-control',
                picture.cell ? 'bg-current/25' : 'bg-current/10',
                inks[picture.tone],
              )}
            >
              <Picture of={picture} className={picture.cell ? 'size-9' : 'size-7'} />
            </span>
          )}
          <span className="min-w-0 flex-1 font-semibold wrap-anywhere">{title}</span>
          {dlc && <Badge tone="info">{t('Baro_WDlc')}</Badge>}
        </span>
        {children}
      </button>
    </li>
  );
}

const pageSize = 60;

function List({
  part,
  found,
  wiki,
  show,
}: {
  part: Exclude<Part, 'jobs' | 'ruins'>;
  found: Found;
  wiki: Wiki;
  show: (key: Key) => void;
}) {
  const { t, say, word } = useWords();
  const { format } = useServer();
  const [most, setMost] = useState(pageSize);
  const count = countOf(found, part);
  return (
    <>
      <Grid>
        {part === 'items' &&
          found.items.slice(0, most).map((item) => (
            <Tile
              key={item.id}
              picture={pictureOf(wiki, 'item', item.id)}
              title={say(item.name)}
              dlc={item.dlc}
              onClick={() => show(keyOf('item', item.id))}
            >
              <span className="text-small text-text-muted">
                {[word(`Kind_${item.kind}`), priceOf(item, t, format.number)].filter(Boolean).join(' · ')}
              </span>
            </Tile>
          ))}
        {part === 'afflictions' &&
          found.afflictions.map(({ id, name, text, dlc, cures }) => (
            <Tile
              key={id}
              picture={pictureOf(wiki, 'affliction', id)}
              title={say(name)}
              dlc={dlc}
              onClick={() => show(keyOf('affliction', id))}
            >
              <span className="text-small text-text-muted">{say(text)}</span>
              {cures.length > 0 && (
                <span className="mt-auto pt-1 text-small">
                  <b className="font-medium">{t('Baro_WTreat')}:</b>{' '}
                  {format.list(
                    cures
                      .slice(0, 3)
                      .flatMap((cure) => wiki.item(cure)?.name ?? [])
                      .map(say),
                  )}
                </span>
              )}
            </Tile>
          ))}
        {part === 'creatures' &&
          found.creatures.map(({ id, name, text, dlc, health, enters }) => (
            <Tile
              key={id}
              picture={pictureOf(wiki, 'creature', id)}
              title={say(name)}
              dlc={dlc}
              onClick={() => show(keyOf('creature', id))}
            >
              <span className="text-small text-text-muted">{say(text)}</span>
              <span className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-small">
                <span>
                  {t('Baro_WHealth')} <b>{format.number(health)}</b>
                </span>
                {enters && <Badge tone="warn">{t('Baro_WEnter')}</Badge>}
              </span>
            </Tile>
          ))}
        {part === 'submarines' &&
          found.submarines.map(({ id, name, dlc, kind, tier, price, crewFrom, crewTo, advice }) => (
            <Tile
              key={id}
              picture={pictureOf(wiki, 'submarine', id)}
              title={name}
              dlc={dlc}
              onClick={() => show(keyOf('submarine', id))}
            >
              <span className="text-small text-text-muted">
                {[
                  word(`Sub_${kind}`),
                  kind !== 'shuttle' && t('Baro_WTier', tier),
                  t('Baro_WPrice', format.number(price)),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {advice[0] && <span className="text-small text-text-muted">{say(advice[0].text)}</span>}
              <span className="text-small">
                {t('Baro_WCrew')}: <b>{crewFrom === crewTo ? crewTo : `${crewFrom}–${crewTo}`}</b>
              </span>
            </Tile>
          ))}
      </Grid>
      {part === 'items' && count > most && (
        <Button onClick={() => setMost(most + pageSize)}>{t('Baro_WMore', count - most)}</Button>
      )}
    </>
  );
}

const priceOf = ({ price, sold }: WikiItem, t: ReturnType<typeof useText>, number: (value: number) => string) =>
  sold && price !== null ? t('Baro_WPrice', number(price)) : t('Baro_WNotSold');

/** How to bring back an artifact, step by step. */
function Ruins({ found, wiki, show }: { found: Found; wiki: Wiki; show: (key: Key) => void }) {
  const { t, say, word } = useWords();
  return (
    <div className="gap-4 lg:columns-2">
      {found.ruins.map(({ id, name, items, steps }) => {
        const plan = vaults[id];
        return (
          <Card key={id} className="mb-4 break-inside-avoid space-y-4 p-4">
            <h2 className="text-heading font-semibold">{say(name)}</h2>
            {plan && (
              <figure className="space-y-2">
                <Plan of={plan} />
                <figcaption className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-caption text-text-muted">
                  {planParts.map((part) => (
                    <span key={part} className="flex items-center gap-1.5">
                      <span aria-hidden="true" className={signs[part]} />
                      {word(`Plan_${part}`)}
                    </span>
                  ))}
                </figcaption>
              </figure>
            )}
            <ol className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-text-subtle">
              {steps.map((step) => (
                <li key={step.en} className="pl-1">
                  {say(step)}
                </li>
              ))}
            </ol>
            {items.length > 0 && (
              <Fact label={t('Baro_WTake')}>
                <Links kind="item" ids={items} wiki={wiki} show={show} />
              </Fact>
            )}
          </Card>
        );
      })}
    </div>
  );
}

const signs: Record<(typeof planParts)[number], string> = {
  button: 'size-3 rounded-full bg-text',
  terminal: 'size-3 rounded-xs bg-text',
  door: 'h-1 w-4 bg-c-amber',
  entrance: 'h-1 w-4 bg-c-mint',
  artifact: 'size-3 rounded-xs border-2 border-c-violet bg-c-violet/25',
};

/** The steps next to it say the same in words. */
function Plan({ of: { walls, doors, entrances, artifact, marks } }: { of: VaultPlan }) {
  return (
    <svg
      viewBox={`0 0 ${planSize.width} ${planSize.height}`}
      aria-hidden="true"
      className="mx-auto w-full max-w-md rounded-control bg-c-sky/10 fill-none"
    >
      <path d={walls} strokeWidth={44} className="stroke-text-subtle" />
      <path d={doors} strokeWidth={26} className="stroke-c-amber" />
      <path d={entrances} strokeWidth={26} className="stroke-c-mint" />
      <rect {...artifact} rx={20} strokeWidth={12} className="fill-c-violet/25 stroke-c-violet" />
      {marks.map(({ x, y, label, terminal }) => {
        const size = label ? 50 : 26;
        return (
          <g key={`${x} ${y}`} className={label ? 'fill-text' : 'fill-text-subtle'}>
            <rect x={x - size} y={y - size} width={size * 2} height={size * 2} rx={terminal ? 10 : size} />
            {label && (
              <text x={x} y={y + 23} textAnchor="middle" fontSize={66} fontWeight={700} className="fill-surface">
                {label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function Jobs({ wiki, show }: { wiki: Wiki; show: (key: Key) => void }) {
  const { word } = useWords();
  const [open, setOpen] = useState(wiki.jobs[0]?.id);
  const job = wiki.jobs.find(({ id }) => id === open);
  return (
    <div className="space-y-5">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {wiki.jobs.map(({ id }) => (
          <li key={id}>
            <button
              type="button"
              aria-pressed={id === open}
              onClick={() => setOpen(id)}
              className="relative isolate flex h-24 w-full items-end overflow-hidden rounded-card border border-border bg-black p-3 text-left font-semibold text-white transition-colors duration-120 hover:border-border-hover aria-pressed:border-brand aria-pressed:ring-2 aria-pressed:ring-brand"
            >
              <Effect look={sceneOf(jobOf(id))} />
              <span
                aria-hidden="true"
                className="absolute inset-0 -z-1 bg-linear-to-t from-black/85 via-black/20 via-60% to-transparent"
              />
              {word(`Job_${id}`)}
            </button>
          </li>
        ))}
      </ul>
      {job && <Job key={job.id} job={job} wiki={wiki} show={show} />}
    </div>
  );
}

function Job({ job, wiki, show }: { job: WikiJob; wiki: Wiki; show: (key: Key) => void }) {
  const { t, say, word } = useWords();
  return (
    <section aria-label={word(`Job_${job.id}`)} className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-2.5 p-4">
          <h3 className="font-semibold">{t('Baro_WSkills')}</h3>
          {job.skills.map(({ skill, from, to, main }) => (
            <div key={skill} className="grid grid-cols-[7rem_1fr_3.5rem] items-center gap-3 text-small">
              <span className={cn(main && 'font-semibold')}>{word(`Skill_${skill}`)}</span>
              <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-sunken">
                <span
                  className={cn('block h-full rounded-full', main ? 'bg-brand' : 'bg-text-subtle')}
                  style={{ width: `${to}%` }}
                />
              </span>
              <span className="text-right tabular-nums">{`${from}–${to}`}</span>
            </div>
          ))}
        </Card>
        <Card className="space-y-2.5 p-4">
          <h3 className="font-semibold">{t('Baro_WGear')}</h3>
          <Links kind="item" ids={job.gear} wiki={wiki} show={show} />
        </Card>
      </div>
      {job.trees.map(({ id, name, steps }) => (
        <div key={id} className="space-y-2.5">
          <h3 className="text-heading font-semibold">{say(name)}</h3>
          <ol className="space-y-3">
            {steps.map(({ pick, of }, index) => (
              <li key={of[0]} className="space-y-2 border-l-2 border-border-strong pl-3.5">
                <p className="text-caption text-text-subtle">
                  {`${index + 1}. `}
                  {of.length > 1 && t('Baro_WPick', pick, of.length)}
                </p>
                <Grid>
                  {of.map((talent) => (
                    <Talent key={talent} id={talent} wiki={wiki} show={show} />
                  ))}
                </Grid>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </section>
  );
}

function Talent({ id, wiki, show, place }: { id: string; wiki: Wiki; show: (key: Key) => void; place?: boolean }) {
  const { t, say, word } = useWords();
  const { format } = useServer();
  const talent = wiki.talent(id);
  const at = wiki.placeOf(id);
  if (!talent || !at) return null;
  const recipes = talent.recipes.flatMap((item) => wiki.item(item)?.name ?? []).map(say);
  return (
    <Tile picture={pictureOf(wiki, 'talent', id)} title={say(talent.name)} onClick={() => show(keyOf('talent', id))}>
      {place && (
        <span className="text-caption text-text-subtle">{`${word(`Job_${at.job.id}`)} · ${say(at.tree.name)}`}</span>
      )}
      {talent.text && <span className="text-small text-text-muted">{say(talent.text)}</span>}
      {recipes.length > 0 && (
        <span className="text-small">
          <b className="font-medium">{t('Baro_WUnlocks')}:</b> {format.list(recipes)}
        </span>
      )}
    </Tile>
  );
}

/** Names that lead to their own pages. */
function Links({ kind, ids, wiki, show }: { kind: EntryKind; ids: string[]; wiki: Wiki; show: (key: Key) => void }) {
  const { say } = useWords();
  const [all, setAll] = useState(false);
  const { t } = useWords();
  const shown = all ? ids : ids.slice(0, 14);
  return (
    <ul className="flex flex-wrap gap-2">
      {shown.map((id) => {
        const name = kind === 'submarine' ? undefined : wiki[kind](id)?.name;
        const picture = pictureOf(wiki, kind, id);
        return (
          name && (
            <li key={id}>
              <button
                type="button"
                onClick={() => show(keyOf(kind, id))}
                className="flex min-h-9 items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-1 text-left text-small hover:border-border-hover hover:bg-hover max-md:min-h-11"
              >
                {isWide(picture) ? (
                  <span className={cn('-ml-1 overflow-hidden rounded-control', water)}>
                    <Picture of={picture} className="h-7" />
                  </span>
                ) : (
                  <Picture of={picture} className={picture.cell ? 'size-6' : 'size-5'} />
                )}
                {say(name)}
              </button>
            </li>
          )
        );
      })}
      {shown.length < ids.length && (
        <li>
          <button
            type="button"
            onClick={() => setAll(true)}
            className="min-h-9 px-1 text-small underline underline-offset-2 max-md:min-h-11"
          >
            {t('Baro_WMore', ids.length - shown.length)}
          </button>
        </li>
      )}
    </ul>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <h3 className="text-small font-semibold">{label}</h3>
      {children}
    </div>
  );
}

const Numbers = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-small">
    {rows.map(([label, value]) => (
      <div key={label} className="contents">
        <dt className="text-text-muted">{label}</dt>
        <dd className="font-medium">{value}</dd>
      </div>
    ))}
  </dl>
);

/** One thing, with everything it is linked to; the way back stays. */
function Entry({ wiki, path, setPath }: { wiki: Wiki; path: Key[]; setPath: (path: Key[]) => void }) {
  const { t, say } = useWords();
  const key = path.at(-1);
  const [kind, id] = (key?.split(':') ?? []) as [EntryKind?, string?];
  const one = kind && id ? wiki[kind](id) : undefined;
  const title = one ? (typeof one.name === 'string' ? one.name : say(one.name)) : '';
  return (
    <Sheet open={!!one} onOpenChange={(open) => !open && setPath([])} title={title}>
      {kind && id && one && (
        <div key={key} className="space-y-5">
          {path.length > 1 && (
            <Button onClick={() => setPath(path.slice(0, -1))}>
              <Icon name="chevron" className="rotate-90" />
              {t('Plan_Back')}
            </Button>
          )}
          <Banner of={pictureOf(wiki, kind, id)} />
          {'dlc' in one && one.dlc && <Badge tone="info">{t('Baro_WDlc')}</Badge>}
          <About kind={kind} id={id} wiki={wiki} show={(next) => setPath([...path, next])} />
        </div>
      )}
    </Sheet>
  );
}

function About({ kind, id, wiki, show }: { kind: EntryKind; id: string; wiki: Wiki; show: (key: Key) => void }) {
  const { t, say, word } = useWords();
  const { format } = useServer();
  const links = (label: string, to: EntryKind, ids: string[]) =>
    ids.length > 0 && (
      <Fact label={label}>
        <Links kind={to} ids={ids} wiki={wiki} show={show} />
      </Fact>
    );
  const advice = (list: WikiAdvice[]) =>
    list.map(({ kind: heading, text }) => (
      <Fact key={heading} label={word(`Advice_${heading}`)}>
        <p className="max-w-prose">{say(text)}</p>
      </Fact>
    ));
  if (kind === 'item') {
    const item = wiki.item(id);
    if (!item) return null;
    const sources = sourcesOf(item, t);
    return (
      <>
        <p className="text-text-muted">{[word(`Kind_${item.kind}`), priceOf(item, t, format.number)].join(' · ')}</p>
        {sources.length > 0 && (
          <Fact label={t('Baro_WWhere')}>
            <Numbers
              rows={sources.map(([name, lines]) => [
                name,
                lines.map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                )),
              ])}
            />
          </Fact>
        )}
        {links(t('Baro_WGrown'), 'item', item.where?.seeds.filter((seed) => seed !== id) ?? [])}
        {item.made
          .filter(({ from }) => from.length > 0)
          .map((recipe, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the ways to make it never change
            <Fact key={index} label={`${t('Baro_WMade')} · ${word(`At_${recipe.at}`)}`}>
              <Ingredients parts={recipe.from} wiki={wiki} show={show} />
              <p className="text-caption text-text-subtle">
                {[
                  t('Baro_WTime', recipe.time),
                  recipe.count > 1 && t('Baro_WCount', recipe.count),
                  ...recipe.skills.map(({ skill, level }) => `${word(`Skill_${skill}`)} ${level}`),
                  recipe.learned && t('Baro_WLearned'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </Fact>
          ))}
        {links(t('Baro_WTaughtBy'), 'talent', wiki.taughtBy(id))}
        {links(t('Baro_WApart'), 'item', wiki.madeFrom(id))}
        {links(t('Baro_WDrops'), 'creature', wiki.droppedBy(id))}
        {item.into.length > 0 && (
          <Fact label={t('Baro_WInto')}>
            <Ingredients parts={item.into} wiki={wiki} show={show} />
            {item.lottery && <p className="text-caption text-text-subtle">{t('Baro_WLottery')}</p>}
          </Fact>
        )}
        {links(t('Baro_WCures'), 'affliction', wiki.cures(id))}
        {links(t('Baro_WUsedIn'), 'item', wiki.usedIn(id))}
      </>
    );
  }
  if (kind === 'affliction') {
    const one = wiki.affliction(id);
    if (!one) return null;
    return (
      <>
        <p>{say(one.text)}</p>
        {one.cures.length > 0 ? (
          links(t('Baro_WTreat'), 'item', one.cures)
        ) : (
          <p className="text-small text-text-muted">{t('Baro_WNoCure')}</p>
        )}
        {links(t('Baro_WFrom'), 'creature', one.from)}
      </>
    );
  }
  if (kind === 'creature') {
    const one = wiki.creature(id);
    if (!one) return null;
    return (
      <>
        <p>{say(one.text)}</p>
        <Numbers
          rows={[
            [t('Baro_WHealth'), format.number(one.health)],
            [t('Baro_WHull'), one.hull > 0 ? format.number(one.hull) : '—'],
            [t('Baro_WEnter'), t(one.enters ? 'Baro_WYes' : 'Baro_WNo')],
          ]}
        />
        {advice(one.advice)}
        {links(t('Baro_WBest'), 'item', one.best)}
        {links(t('Baro_WGives'), 'affliction', one.gives)}
        {links(t('Baro_WLoot'), 'item', one.loot)}
      </>
    );
  }
  if (kind === 'talent') {
    const one = wiki.talent(id);
    const place = wiki.placeOf(id);
    if (!one || !place) return null;
    return (
      <>
        <p className="text-text-muted">{`${word(`Job_${place.job.id}`)} · ${say(place.tree.name)}`}</p>
        {one.text && <p>{say(one.text)}</p>}
        {links(t('Baro_WUnlocks'), 'item', one.recipes)}
      </>
    );
  }
  const one = wiki.submarine(id);
  if (!one) return null;
  return (
    <>
      <Numbers
        rows={[
          [t('Baro_WKind'), word(`Sub_${one.kind}`)],
          ...(one.kind === 'shuttle' ? [] : [[t('Baro_WTier', '').trim(), one.tier] as [string, ReactNode]]),
          [t('Baro_WCost'), t('Baro_WPrice', format.number(one.price))],
          [t('Baro_WCrew'), one.crewFrom === one.crewTo ? one.crewTo : `${one.crewFrom}–${one.crewTo}`],
          [t('Baro_WSize'), t('Baro_WMeters', one.length, one.height)],
          [t('Baro_WGuns'), one.guns],
          [t('Baro_WCargo'), one.cargo],
        ]}
      />
      {advice(one.advice)}
    </>
  );
}

function Ingredients({ parts: list, wiki, show }: { parts: WikiItem['into']; wiki: Wiki; show: (key: Key) => void }) {
  return (
    <ul className="space-y-1.5">
      {list.map(({ of, count }) => (
        <li key={of.join()} className="flex items-start gap-2.5">
          <span className="min-w-7 pt-1.5 text-right text-small font-semibold tabular-nums">{count} ×</span>
          <Links kind="item" ids={of} wiki={wiki} show={show} />
        </li>
      ))}
    </ul>
  );
}
