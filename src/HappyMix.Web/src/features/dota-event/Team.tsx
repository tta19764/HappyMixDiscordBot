import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card, IconButton } from '@/components/ui';
import { Pick } from '@/groups/MatchRow';
import { useText } from '@/lib/useText';
import { Check, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import {
  firstFilter,
  heroesFor,
  heroOf,
  heroPicture,
  kinds,
  type Level,
  levels,
  mostTeammates,
  type Run,
  say,
  withOpened,
  withTeammate,
} from './event';
import { Chooser, HeroButton, Options, Search } from './parts';
import { bestWith, type Candidate, missingIn, picksFor } from './picks';
import { forCogs } from './upgrades';

type Change = (run: Run) => void;
const shownFirst = 6;

/** Whom to take when the teammates have already chosen. */
export function Team({ run, onChange }: { run: Run; onChange: Change }) {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <Mates run={run} onChange={onChange} />
      <Picks run={run} onChange={onChange} />
    </div>
  );
}

function Mates({ run, onChange }: { run: Run; onChange: Change }) {
  const t = useText();
  const { format } = useServer();
  const [search, setSearch] = useState('');
  const places = Array.from({ length: mostTeammates }, (_, place) => run.team[place]);
  return (
    <Card className="min-w-0 space-y-3 p-4">
      <div>
        <h3 className="font-semibold">{t('De_TeamTitle')}</h3>
        <p className="mt-1 text-small text-text-muted">{t('De_TeamLead')}</p>
      </div>
      <ul aria-label={t('De_TeamHeroes')} className="space-y-2">
        {places.map((key, place) => (
          <li
            key={key ?? place}
            className="flex min-h-12 items-center gap-3 rounded-control border border-border bg-surface-2 px-2"
          >
            {key ? (
              <>
                <Pick name={heroOf(key).name} url={heroPicture(key)} className="h-8 w-14" />
                <span className="min-w-0 flex-1 truncate font-medium">{heroOf(key).name}</span>
                <span className="text-caption text-text-muted">{t(kinds[heroOf(key).kind])}</span>
                <IconButton
                  label={t('De_TeamRemove', heroOf(key).name)}
                  className="border-transparent"
                  onClick={() => onChange(withTeammate(run, key))}
                >
                  <Icon name="close" />
                </IconButton>
              </>
            ) : (
              <span className="px-1 text-small text-text-subtle">{t('De_TeamEmpty')}</span>
            )}
          </li>
        ))}
      </ul>
      {run.team.length > 0 && <Button onClick={() => onChange({ ...run, team: [] })}>{t('De_TeamClear')}</Button>}
      <Search label={t('De_FindHero')} value={search} onChange={setSearch} />
      <ul className="no-scrollbar -mx-1 grid auto-cols-[6.25rem] grid-flow-col grid-rows-2 gap-2 overflow-x-auto p-1 lg:max-h-[50vh] lg:grid-flow-row lg:grid-cols-3 lg:grid-rows-none lg:overflow-y-auto">
        {heroesFor({ ...firstFilter, search }, run.level).map(({ key, winRate }) => (
          <li key={key}>
            <HeroButton
              hero={key}
              chosen={run.team.includes(key)}
              disabled={run.team.length >= mostTeammates && !run.team.includes(key)}
              note={`${format.number(winRate)}%`}
              onClick={() => {
                onChange(withTeammate(run, key));
                setSearch('');
              }}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Picks({ run, onChange }: { run: Run; onChange: Change }) {
  const t = useText();
  const { format } = useServer();
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [all, setAll] = useState(false);
  const found = picksFor(run, onlyOpen);
  const missing = missingIn(run.team).map((kind) => t(kinds[kind]));
  return (
    <Card className="min-w-0">
      <div className="space-y-3 p-4 sm:p-5">
        <div>
          <h3 className="text-heading font-semibold">{t('De_Picks')}</h3>
          <p className="mt-1 max-w-prose text-small text-text-muted">
            {t(run.team.length > 0 ? 'De_PicksLead' : 'De_PicksFirst')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Segments
            label={t('De_Level')}
            value={run.level}
            options={(['low', 'high'] satisfies Level[]).map((level) => ({
              value: level,
              label: say(levels[level], t.language),
            }))}
            onChange={(level) => onChange({ ...run, level })}
          />
          <Check label={t('De_PicksOpen')} checked={onlyOpen} onChange={(event) => setOnlyOpen(event.target.checked)} />
          <MyHeroes run={run} onChange={onChange} />
        </div>
        {run.team.length > 0 && (
          <p className="font-medium">{missing.length > 0 ? t('De_Missing', format.list(missing)) : t('De_Whole')}</p>
        )}
      </div>
      <ol aria-label={t('De_Picks')} className="divide-y divide-border border-t border-border">
        {found.slice(0, all ? found.length : shownFirst).map((one, index) => (
          <Picked
            key={one.hero.key}
            one={one}
            place={index + 1}
            level={run.level}
            onOpen={() => onChange({ ...run, hero: one.hero.key, part: 'mine' })}
          />
        ))}
      </ol>
      {!all && found.length > shownFirst && (
        <div className="border-t border-border p-3">
          <Button className="w-full" onClick={() => setAll(true)}>
            {t('De_ShowAll', found.length)}
          </Button>
        </div>
      )}
    </Card>
  );
}

/** Which heroes that cost Cogs are open already. */
function MyHeroes({ run, onChange }: { run: Run; onChange: Change }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Chooser
      title={t('De_MyHeroes')}
      find={t('De_FindName')}
      button={
        <>
          <Icon name="check" />
          {t('De_MyHeroes')}
        </>
      }
    >
      {(search) => (
        <>
          <p className="mb-3 text-small text-text-muted">{t('De_ToOpenLead', say(levels[run.level], t.language))}</p>
          <Options
            chosen={run.opened}
            options={forCogs(run.level)
              .filter(({ name }) => name.toLowerCase().includes(search.trim().toLowerCase()))
              .map((hero) => ({
                key: hero.key,
                name: hero.name,
                picture: <Pick name={hero.name} url={heroPicture(hero.key)} className="h-8 w-14" />,
                text: t('De_Won', format.number(hero[run.level].winRate)),
                aside: run.opened.includes(hero.key) ? (
                  <Badge tone="good">{t('De_HaveHero')}</Badge>
                ) : (
                  <Badge>{t.count('De_Price', hero.cogs)}</Badge>
                ),
              }))}
            onChoose={(key) => onChange(withOpened(run, key))}
          />
        </>
      )}
    </Chooser>
  );
}

function Picked({ one, place, level, onOpen }: { one: Candidate; place: number; level: Level; onOpen: () => void }) {
  const t = useText();
  const { format } = useServer();
  const { hero, winRate, pairs, fills } = one;
  const best = bestWith(one, level);
  return (
    <li>
      <button
        type="button"
        title={t('De_OpenBuild')}
        onClick={onOpen}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-120 hover:bg-hover sm:gap-4 sm:px-5"
      >
        <span className="w-5 shrink-0 text-right text-text-subtle tabular-nums max-sm:hidden">{place}</span>
        <Pick name={hero.name} url={heroPicture(hero.key)} className="h-9 w-16 max-sm:h-7 max-sm:w-12" />
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <strong className="font-semibold">{hero.name}</strong>
            {fills ? <Badge tone="good">{t('De_Fills', t(kinds[fills]))}</Badge> : <Badge>{t(kinds[hero.kind])}</Badge>}
          </span>
          {pairs.length > 0 && (
            <span className="block text-small text-text-muted tabular-nums">
              {pairs.map((pair) => t('De_With', heroOf(pair.hero).name, format.number(pair.winRate))).join(' · ')}
            </span>
          )}
          {best && (
            <span className="block text-small text-mint">
              {t('De_Better', format.number(best.more), heroOf(best.hero).name)}
            </span>
          )}
        </span>
        <span className="font-semibold tabular-nums">{format.number(winRate)}%</span>
        <Icon name="next" className="shrink-0 text-text-subtle" />
      </button>
    </li>
  );
}
