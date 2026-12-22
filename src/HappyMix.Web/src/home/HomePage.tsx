import { type UseQueryResult, useQueries, useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { RiotNotice } from '@/components/GameRank';
import { Icon } from '@/components/Icon';
import { Button, Card, LinkButton, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { NoticeBell } from '@/shell/NoticeBell';
import { useServer } from '@/shell/ServerContext';
import { arrange } from './arrange';
import { listNeeds } from './needs';
import { blocks } from './registry';
import { showsRiotRank } from './YoursStrip';

const EditHome = lazy(() => import('./EditHome'));

export function HomePage() {
  const t = useText();
  const { queries } = useServer();
  const { data: layout, isPending } = useQuery(queries.layout);

  const [editing, setEditing] = useState(false);
  const [edited, setEdited] = useState(false);

  const hidden = useMemo(() => new Set(layout?.hidden), [layout]);
  const { data: yours } = useQuery({ ...queries.yours, enabled: !!layout && !hidden.has('yours') });
  const keys = (layout?.order ?? []).filter((key) => blocks[key] && !hidden.has(key));
  const results = useQueries({ queries: keys.map((key) => (blocks[key] as (typeof blocks)[string]).query(queries)) });
  // Blocks load separately; one with nothing to show takes no place.
  const shown = keys
    .map((key, index) => ({
      key,
      block: blocks[key] as (typeof blocks)[string],
      result: results[index] as UseQueryResult,
    }))
    .filter(({ block, result }) => result.data === undefined || !block.isEmpty(result.data, hidden));

  const render = (item: (typeof shown)[number]) => <BlockFrame key={item.key} item={item} hidden={hidden} />;
  return (
    <>
      <Header
        onEdit={() => {
          setEdited(true);
          setEditing(true);
        }}
      />
      {isPending ? (
        <Skeleton className="h-58" />
      ) : (
        <div className="space-y-8 md:space-y-9">
          {arrange(shown, (item) => item.block.area).map((row) =>
            row.kind === 'full' ? (
              render(row.item)
            ) : (
              // Two columns on a wide screen. On a phone the columns dissolve and the member's own order counts.
              <div
                key={`columns-${row.items[0]?.key}`}
                className={cn(
                  'flex flex-col gap-8 lg:grid lg:items-start lg:gap-x-8',
                  row.kind === 'columns' && 'lg:grid-cols-[minmax(0,1fr)_19rem]',
                  row.kind === 'side' && 'lg:grid-cols-2',
                )}
              >
                {row.kind === 'columns'
                  ? (['main', 'side'] as const).map((area) => (
                      <div key={area} className="contents lg:block lg:space-y-9">
                        {row.items.map((item, index) =>
                          item.block.area === area ? (
                            <div key={item.key} style={{ order: index }}>
                              {render(item)}
                            </div>
                          ) : null,
                        )}
                      </div>
                    ))
                  : row.items.map(render)}
              </div>
            ),
          )}
          {shown.length === 0 && (
            <Card className="flex flex-wrap items-center gap-4 p-5">
              <p className="flex-1 text-text-muted">{t(keys.length === 0 ? 'Home_Empty' : 'Home_Quiet')}</p>
              {keys.length === 0 && <Button onClick={() => setEditing(true)}>{t('EditHome')}</Button>}
            </Card>
          )}
        </div>
      )}
      {showsRiotRank(yours, hidden) && <RiotNotice />}
      {edited && layout && (
        <Suspense>
          <EditHome open={editing} onOpenChange={setEditing} layout={layout} />
        </Suspense>
      )}
    </>
  );
}

function BlockFrame({
  item: { key, block, result },
  hidden,
}: {
  item: { key: string; block: (typeof blocks)[string]; result: UseQueryResult };
  hidden: ReadonlySet<string>;
}) {
  const t = useText();
  if (result.data !== undefined) return <block.Component data={result.data} hidden={hidden} />;
  const title = t(`Block_${key}` as TextKey);
  if (result.isError)
    return (
      <Card className="flex flex-wrap items-center gap-4 p-5" role="alert">
        <p className="flex-1 text-small text-text-muted">
          <b className="font-medium text-text">{title}.</b> {t('Error_Block')}
        </p>
        <Button onClick={() => void result.refetch()}>
          <Icon name="refresh" />
          {t('Error_Retry')}
        </Button>
      </Card>
    );
  return (
    <section aria-label={title} aria-busy="true">
      {key !== 'yours' && <h2 className="mb-3 text-heading font-semibold">{title}</h2>}
      <Skeleton className={block.height} />
    </section>
  );
}

function Header({ onEdit }: { onEdit: () => void }) {
  const t = useText();
  const { server, session, queries, person, format } = useServer();
  const { data: needs } = useQuery(queries.needs);
  const [now, setNow] = useState(() => new Date());
  // The greeting and the date stay right in a tab that is open all day.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const hour = format.hourNow(now);
  const greeting =
    hour >= 5 && hour < 12 ? 'Greeting_Morning' : hour >= 12 && hour < 18 ? 'Greeting_Day' : 'Greeting_Evening';
  const waiting = needs ? listNeeds(needs).length : undefined;
  return (
    <header className="mb-6 flex items-start gap-3 md:mb-8">
      <div className="min-w-0 flex-1">
        <h1 className="text-[1.375rem]/8 font-semibold md:text-display">{t(greeting, person(session.userId).name)}</h1>
        <p className="mt-0.5 text-small text-text-muted md:text-body">
          <span className="max-md:hidden">{format.fullDay(now)}. </span>
          {waiting !== undefined && (waiting === 0 ? t('Waiting_zero') : t.count('Waiting', waiting))}
        </p>
      </div>
      <Button variant="quiet" onClick={onEdit} className="max-md:px-2" aria-label={t('EditHome')}>
        <Icon name="pencil" className="md:hidden" />
        <span className="max-md:hidden">{t('EditHome')}</span>
      </Button>
      <NoticeBell className="max-md:hidden" />
      <LinkButton variant="primary" href={`/events/${server.id}/new`} className="max-md:hidden">
        {t('Action_NewEvent')}
      </LinkButton>
    </header>
  );
}
