import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { CalendarRelease, CalendarView } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Badge, Button, Card, IconButton, type Tone } from '@/components/ui';
import { cn } from '@/lib/cn';
import { noon } from '@/lib/format';
import { keptSwitch } from '@/lib/keptSwitch';
import { useText } from '@/lib/useText';
import { PersonButton } from '@/people/PersonCard';
import { Check, Empty, Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import {
  aboutOf,
  addMonths,
  dotsOf,
  type Entry,
  entriesIn,
  entriesOn,
  foldReleases,
  kindIcons,
  kindTexts,
  kindTones,
  nameOf,
  weeksOf,
} from './parts';
import { inLanguage, releaseKinds, whatOf } from './releases';

const releasesShown = keptSwitch('hm-calendar-releases');
const nothing: CalendarRelease[] = [];

const chipTones: Record<Tone, string> = {
  plain: 'bg-surface-2 text-text-muted',
  warn: 'bg-warn-tint text-warn',
  info: 'bg-inherit-tint text-inherit',
  good: 'bg-mint-tint text-mint',
  live: 'bg-danger-tint text-danger',
};

/** What comes out has an outline instead of a color: it is the reader's own, not the server's. */
const outlined = 'border border-border-strong bg-transparent text-text';
const chipOf = (entry: Entry) => (entry.type === 'release' ? outlined : chipTones[toneOf(entry)]);

const toneOf = (entry: Entry): Tone =>
  entry.type === 'celebration' ? kindTones[entry.celebration.kind] : entry.type === 'birthday' ? 'live' : 'plain';

const iconOf = (entry: Entry): IconName =>
  entry.type === 'celebration'
    ? kindIcons[entry.celebration.kind]
    : entry.type === 'birthday'
      ? 'cake'
      : entry.type === 'release'
        ? 'clips'
        : 'sun';

export function MonthTab() {
  const t = useText();
  const { queries, format } = useServer();
  const today = format.dateOf(new Date());
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState<string>();
  const weeks = weeksOf(month);
  const [from = month, to = month] = [weeks[0]?.[0], weeks.at(-1)?.at(-1)];
  const view = useQuery(queries.calendar(from, to));
  const withReleases = releasesShown.useIsOn();
  const found = useQuery({ ...queries.calendarReleases(from, to), enabled: withReleases });
  const releases = withReleases && found.data ? inLanguage(found.data, t.language) : nothing;
  const show = (next: string) => {
    setMonth(next);
    setDay(undefined);
  };
  const [year = '', number = '1'] = month.split('-');
  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <h2 aria-live="polite" className="min-w-0 flex-1 text-heading font-semibold">
          {format.month(Number(number))} {year}
        </h2>
        {month !== today.slice(0, 7) && <Button onClick={() => show(today.slice(0, 7))}>{t('Today')}</Button>}
        <IconButton label={t('Calendar_Previous')} onClick={() => show(addMonths(month, -1))}>
          <Icon name="previous" />
        </IconButton>
        <IconButton label={t('Calendar_Next')} onClick={() => show(addMonths(month, 1))}>
          <Icon name="next" />
        </IconButton>
      </div>
      <div className="mb-4">
        <Check
          label={t('Calendar_Releases')}
          hint={t('Calendar_ReleasesHint')}
          checked={withReleases}
          onChange={(event) => releasesShown.turn(event.target.checked)}
        />
      </div>
      {withReleases && found.isError && (
        <div className="mb-4">
          <Loaded query={found}>{() => null}</Loaded>
        </div>
      )}
      <Loaded query={view} skeleton="h-120">
        {(data) => (
          <>
            <Card className="mb-6 overflow-hidden">
              <div aria-hidden="true" className="grid grid-cols-7 border-b border-border">
                {weeks[0]?.map((date) => (
                  <span key={date} className="px-2 py-2 text-center text-caption text-text-subtle md:text-left">
                    {format.weekday(date, 'short')}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-px bg-border">
                {weeks.flat().map((date) => (
                  <Day
                    key={date}
                    date={date}
                    entries={entriesOn(data, date, releases)}
                    outside={!date.startsWith(month)}
                    today={date === data.today}
                    chosen={date === day}
                    onClick={() => setDay(date === day ? undefined : date)}
                  />
                ))}
              </div>
            </Card>
            <Agenda view={data} releases={releases} month={month} day={day} open={setDay} />
          </>
        )}
      </Loaded>
    </>
  );
}

function Day({
  date,
  entries,
  outside,
  today,
  chosen,
  onClick,
}: {
  date: string;
  entries: Entry[];
  outside: boolean;
  today: boolean;
  chosen: boolean;
  onClick: () => void;
}) {
  const t = useText();
  const { person, format } = useServer();
  const most = entries.length > 3 ? 2 : 3;
  const title = (entry: Entry) =>
    entry.type === 'celebration'
      ? nameOf(t, entry.celebration)
      : entry.type === 'release'
        ? entry.release.title
        : person(entry.type === 'birthday' ? entry.userId : entry.vacation.userId).name;
  const full = format.fullDay(noon(date));
  return (
    <button
      type="button"
      aria-pressed={chosen}
      aria-current={today ? 'date' : undefined}
      aria-label={entries.length ? t('Calendar_OnDay', full, entries.length) : full}
      onClick={onClick}
      className={cn(
        'flex min-h-14 min-w-0 flex-col gap-1 bg-surface p-1.5 text-left transition-colors duration-120 hover:bg-hover md:min-h-27',
        'aria-pressed:ring-2 aria-pressed:ring-brand aria-pressed:ring-inset',
        outside && 'bg-sunken text-text-subtle',
      )}
    >
      <span
        className={cn(
          'flex size-6.5 shrink-0 items-center justify-center rounded-full text-small font-medium max-md:self-center',
          today && 'bg-brand text-brand-ink',
        )}
      >
        {Number(date.slice(8))}
      </span>
      <span className="flex min-w-0 flex-wrap justify-center gap-1 md:hidden">
        {dotsOf(entries).map((entry) => (
          <span key={entry.key} className={cn('flex', chipTones[toneOf(entry)], 'bg-transparent')}>
            <span
              className={cn('size-1.5 rounded-full', entry.type === 'release' ? 'border border-current' : 'bg-current')}
            />
          </span>
        ))}
      </span>
      <span className="hidden min-w-0 flex-col gap-1 md:flex">
        {entries.slice(0, most).map((entry) => (
          <span
            key={entry.key}
            className={cn('flex min-w-0 items-center gap-1 rounded-[3px] px-1.5 py-0.5', chipOf(entry))}
          >
            <Icon name={iconOf(entry)} className="size-3.5 shrink-0" />
            <span className="truncate text-caption">{title(entry)}</span>
          </span>
        ))}
        {entries.length > most && (
          <span className="px-1.5 text-caption text-text-subtle">+{entries.length - most}</span>
        )}
      </span>
    </button>
  );
}

/** The chosen day, or the whole month, in words. */
function Agenda({
  view,
  releases,
  month,
  day,
  open,
}: {
  view: CalendarView;
  releases: CalendarRelease[];
  month: string;
  day: string | undefined;
  open: (day: string | undefined) => void;
}) {
  const t = useText();
  const { format } = useServer();
  const entries = day ? entriesOn(view, day, releases) : foldReleases(entriesIn(view, month, releases));
  return (
    <section aria-label={day ? format.fullDay(noon(day)) : t('Calendar_Month')}>
      {day && (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h3 className="min-w-0 flex-1 text-heading font-semibold">{format.fullDay(noon(day))}</h3>
          <Button onClick={() => open(undefined)}>{t('Calendar_WholeMonth')}</Button>
        </div>
      )}
      {entries.length === 0 ? (
        <Empty title={t(day ? 'Calendar_NothingDay' : 'Calendar_NothingMonth')} />
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {entries.map((entry, index) => (
              <li key={entry.key} className="flex gap-3 p-4 md:gap-5">
                {!day && (
                  <span className="w-14 shrink-0 text-small md:w-28">
                    {entries[index - 1]?.date !== entry.date && (
                      <>
                        <span className="block font-semibold">{format.dayShortMonth(noon(entry.date))}</span>
                        <span className="text-text-subtle">{format.weekday(entry.date, 'short')}</span>
                      </>
                    )}
                  </span>
                )}
                {entry.type === 'more' ? (
                  <Button onClick={() => open(entry.date)}>{t('Calendar_MoreReleases', entry.count)}</Button>
                ) : (
                  <>
                    <span
                      className={cn('flex size-8 shrink-0 items-center justify-center rounded-control', chipOf(entry))}
                    >
                      <Icon name={iconOf(entry)} className="size-4.5" />
                    </span>
                    <Words entry={entry} />
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

function Words({ entry }: { entry: Entry }) {
  const t = useText();
  const { person, format } = useServer();
  if (entry.type === 'release') return <Release release={entry.release} />;
  if (entry.type === 'celebration') {
    const about = aboutOf(t, entry.celebration);
    return (
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium wrap-anywhere">{nameOf(t, entry.celebration)}</span>
          <Badge tone={kindTones[entry.celebration.kind]}>{t(kindTexts[entry.celebration.kind])}</Badge>
        </p>
        {about && <p className="mt-1 max-w-prose text-small text-text-muted wrap-anywhere">{about}</p>}
      </div>
    );
  }
  const id = entry.type === 'birthday' ? entry.userId : entry.vacation.userId;
  return (
    <div className="min-w-0 flex-1">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <PersonButton id={id} className="font-medium">
          {person(id).name}
        </PersonButton>
        <Badge tone={toneOf(entry)}>{t(entry.type === 'birthday' ? 'Calendar_Birthday' : 'Calendar_Vacation')}</Badge>
      </p>
      {entry.type === 'vacation' && (
        <p className="mt-1 text-small text-text-muted wrap-anywhere">
          {format.range(entry.vacation.from, entry.vacation.to)}
          {entry.vacation.note && ` · ${entry.vacation.note}`}
        </p>
      )}
    </div>
  );
}

/** A title that comes out, with links to its page in the catalog and to the lists it is on. */
function Release({ release }: { release: CalendarRelease }) {
  const t = useText();
  const { server, format } = useServer();
  return (
    <div className="min-w-0 flex-1">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium wrap-anywhere">
          {release.url ? (
            <a href={release.url} target="_blank" rel="noreferrer" className="hover:underline">
              {release.title}
            </a>
          ) : (
            release.title
          )}
        </span>
        <Badge>{t(releaseKinds[release.kind] ?? 'Watch_Film')}</Badge>
      </p>
      <p className="mt-1 text-small text-text-muted">
        {whatOf(t, release)}
        {release.at && ` · ${format.time(release.at)}`}
      </p>
      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-small">
        {release.lists.map(({ groupId, name }) => (
          <AppLink
            key={groupId}
            href={name === null ? `/profile/${server.id}/watch#watchlist` : `/groups/${server.id}/${groupId}#watchlist`}
            className="text-text-subtle underline underline-offset-3 wrap-anywhere hover:text-text"
          >
            {name ?? t('Prof_Watchlist')}
          </AppLink>
        ))}
      </p>
    </div>
  );
}
