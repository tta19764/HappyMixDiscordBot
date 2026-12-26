import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { type CrewJob, type CrewJobRow, type CrewPage, setMyJobs } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Effect } from '@/looks/Dressed';
import { Avatars, Choice, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { CrewRoles } from './CrewRoles';
import { crewFor, crewParts, picked, playersOf, sceneOf, withJobs } from './crew';

/** Who plays which job on the submarine, and which posts are still empty. */
export function CrewTab() {
  const t = useText();
  const { server, session, queries } = useServer();
  const query = useQuery(queries.crew);
  const [roles, setRoles] = useState(false);
  const choose = useChange<CrewJob[]>({
    refresh: crewParts,
    send: async (jobs) => {
      const { data } = await setMyJobs({ path: { guildId: server.id }, body: { jobs }, throwOnError: true });
      if (data === 'failed') toast.error(t('Baro_RoleFailed'));
    },
    show: (jobs, set) => set(queries.crew, withJobs(session.userId, jobs)),
  });
  return (
    <Loaded query={query} skeleton="h-96">
      {(page) => (
        <div className="space-y-8">
          <section>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <p className="max-w-prose flex-1 basis-72 text-text-muted">{t('Baro_PickLead', page.mostJobs)}</p>
              {server.administrator && (
                <Button className="max-md:w-full" onClick={() => setRoles(true)}>
                  <Icon name="shield" />
                  {t('Baro_Roles')}
                </Button>
              )}
            </div>
            <ul className="page-in grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {page.jobs.map((row) => (
                <li key={row.job}>
                  <Job
                    row={row}
                    page={page}
                    onPick={() => {
                      const next = picked(page.mine, row.job, page.mostJobs);
                      if (next) choose.mutate(next);
                      else toast.error(t('Baro_Full', page.mostJobs));
                    }}
                  />
                </li>
              ))}
            </ul>
            {session.language === 'uk' && <p className="mt-3 text-caption text-text-subtle">{t('Baro_OwnNames')}</p>}
          </section>
          <Tonight page={page} />
          {roles && <CrewRoles close={() => setRoles(false)} />}
        </div>
      )}
    </Loaded>
  );
}

function Job({ row: { job }, page, onPick }: { row: CrewJobRow; page: CrewPage; onPick: () => void }) {
  const t = useText();
  const { person, format } = useServer();
  const name = t(`Baro_Job_${job}`);
  const { first, spare } = playersOf(page.people, job);
  const place = page.mine.indexOf(job) + 1;
  return (
    <button
      type="button"
      aria-pressed={place > 0}
      aria-label={place > 0 ? t('Baro_Mine', name, place) : t('Baro_Pick', name)}
      aria-describedby={`job-${job}`}
      onClick={onPick}
      className={cn(
        // The scenes are deep under water in every theme, so the text on them is always light.
        'group relative isolate flex h-52 w-full cursor-pointer flex-col justify-end overflow-hidden rounded-card border bg-[#050b10] p-4 text-left text-white transition-[border-color,box-shadow] duration-180',
        place > 0 ? 'border-brand ring-1 ring-brand' : 'border-border hover:border-border-hover',
      )}
    >
      <Effect look={sceneOf(job)} />
      <span
        aria-hidden="true"
        className="absolute inset-0 -z-1 bg-linear-to-t from-black/85 via-black/30 via-55% to-transparent"
      />
      <span
        aria-hidden="true"
        className={cn(
          'absolute top-3 right-3 grid min-w-7 place-items-center rounded-full border px-2 text-small/7 font-semibold',
          place > 0 ? 'border-brand bg-brand text-brand-ink' : 'border-white/50 bg-black/45',
        )}
      >
        {place > 0 ? place === 1 ? `1 · ${t('Baro_Main')}` : place : <Icon name="plus" className="size-4" />}
      </span>
      <span className="text-[1.25rem]/7 font-semibold">{name}</span>
      <span id={`job-${job}`} className="mt-0.5 block space-y-2">
        <span className="block text-small text-white/80">{t(`Baro_Duty_${job}`)}</span>
        <span className="flex min-h-8 items-center gap-2 text-small">
          <Avatars ids={first} max={4} />
          <span className="line-clamp-2 min-w-0">
            {first.length > 0 ? (
              format.list(first.map((id) => person(id).name))
            ) : (
              <span className="text-amber-200">{t('Baro_Nobody')}</span>
            )}
            {spare.length > 0 && (
              <span className="block text-caption text-white/70">
                {t('Baro_StandIn', format.list(spare.map((id) => person(id).name)))}
              </span>
            )}
          </span>
        </span>
      </span>
    </button>
  );
}

/** Puts a crew together from the people who play now. */
function Tonight({ page }: { page: CrewPage }) {
  const t = useText();
  const { person, format } = useServer();
  const [away, setAway] = useState<string[]>([]);
  const { crew, missing } = crewFor(page.people.filter(({ userId }) => !away.includes(userId)));
  return (
    <section aria-labelledby="tonight">
      <h2 id="tonight" className="text-heading font-semibold">
        {t('Baro_Tonight')}
      </h2>
      {page.people.length === 0 ? (
        <p className="mt-1 text-text-muted">{t('Baro_TonightEmpty')}</p>
      ) : (
        <>
          <p className="mt-1 mb-3 text-text-muted">{t('Baro_TonightLead')}</p>
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            {page.people.map(({ userId }) => (
              <Choice
                key={userId}
                aria-pressed={!away.includes(userId)}
                onClick={() => setAway(away.includes(userId) ? away.filter((id) => id !== userId) : [...away, userId])}
              >
                <Avatars ids={[userId]} />
                <span className="min-w-0 wrap-anywhere">{person(userId).name}</span>
              </Choice>
            ))}
          </div>
          <Card className="p-4">
            <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
              {crew.map(({ job, people }) => (
                <li key={job} className="flex min-h-9 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="h-6 w-1 shrink-0 rounded-full"
                    style={{ background: page.jobs.find((row) => row.job === job)?.color }}
                  />
                  <span className="w-32 shrink-0 text-text-muted">{t(`Baro_Job_${job}`)}</span>
                  {people.length > 0 ? (
                    <span className="min-w-0 font-medium wrap-anywhere">
                      {format.list(people.map((id) => person(id).name))}
                    </span>
                  ) : missing.includes(job) ? (
                    <Badge tone="warn">{t('Baro_Empty')}</Badge>
                  ) : (
                    <span className="text-text-subtle">–</span>
                  )}
                </li>
              ))}
            </ul>
            <p role="status" className={cn('mt-3 font-medium', missing.length > 0 ? 'text-warn' : 'text-mint')}>
              {missing.length > 0
                ? t('Baro_Missing', format.list(missing.map((job) => t(`Baro_Job_${job}`))))
                : t('Baro_Ready')}
            </p>
          </Card>
        </>
      )}
    </section>
  );
}
