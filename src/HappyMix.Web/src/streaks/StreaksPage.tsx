import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHead } from '@/admin/parts';
import { markStreakDay, type StreakCard, type StreaksPage as StreaksData, unmarkStreakDay } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { BrandIcon } from '@/components/Logos';
import { brandOf } from '@/components/pictured';
import { Badge, Button, Card, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { noon } from '@/lib/format';
import { useText } from '@/lib/useText';
import { Empty, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { EditStreak } from './EditStreak';
import { everyText, markDay, streakParts } from './rules';

/** One's own streaks: what they do every day, and when HappyMix reminds them of it. */
export function StreaksPage() {
  const t = useText();
  const { queries } = useServer();
  const [open, setOpen] = useState<'new' | StreakCard>();
  const query = useQuery(queries.streaks);
  return (
    <>
      <PageHead
        title={t('Streaks_Title')}
        lead={t('Streaks_Lead')}
        aside={
          <Button
            variant="primary"
            className="max-md:w-full"
            disabled={!query.data || query.data.streaks.length >= query.data.most}
            onClick={() => setOpen('new')}
          >
            <Icon name="plus" />
            {t('Streaks_Add')}
          </Button>
        }
      />
      <Loaded query={query} skeleton="h-60">
        {(page) =>
          page.streaks.length === 0 ? (
            <Empty title={t('Streaks_Empty')} body={t('Streaks_EmptyBody')} />
          ) : (
            <ul className="grid gap-4 lg:grid-cols-2">
              {page.streaks.map((streak) => (
                <li key={streak.id}>
                  <Streak streak={streak} page={page} onEdit={() => setOpen(streak)} />
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {open && query.data && (
        <EditStreak page={query.data} streak={open === 'new' ? undefined : open} close={() => setOpen(undefined)} />
      )}
    </>
  );
}

function Streak({ streak, page, onEdit }: { streak: StreakCard; page: StreaksData; onEdit: () => void }) {
  const t = useText();
  const { server, queries, format } = useServer();
  const mark = useChange<{ day: string; done: boolean }>({
    refresh: streakParts,
    send: ({ day, done }) =>
      (done ? markStreakDay : unmarkStreakDay)({
        path: { guildId: server.id, id: streak.id, day },
        throwOnError: true,
      }),
    show: ({ day, done }, set) => set(queries.streaks, markDay(streak.id, day, done)),
  });
  const where =
    streak.target === 'channel'
      ? streak.channelName && `#${streak.channelName}`
      : t(streak.target === 'app' ? 'Streaks_App' : 'Streaks_Message');
  return (
    <Card className="flex h-full flex-col gap-4 p-4">
      <div className="flex items-start gap-3">
        {brandOf(streak.name) ? (
          <BrandIcon of={streak.name} className={cn('mt-0.5 size-6', streak.doneToday ? 'text-mint' : 'text-warn')} />
        ) : (
          <Icon name="flame" className={cn('mt-0.5 size-6', streak.doneToday ? 'text-mint' : 'text-warn')} />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-heading wrap-anywhere">{streak.name}</h2>
          <p className="text-text-muted">{t.count('Streaks_Days', streak.days)}</p>
        </div>
        <IconButton label={`${t('Streaks_Change')}: ${streak.name}`} onClick={onEdit}>
          <Icon name="pencil" />
        </IconButton>
      </div>
      <ul className="grid grid-cols-7 gap-1.5">
        {streak.week.map(({ day, done, canMark }) => {
          const name = t(done ? 'Streaks_DayDone' : 'Streaks_DayMissed', format.shortDate(noon(day)));
          const look = cn(
            'flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-control border text-caption',
            done ? 'border-transparent bg-mint-tint text-mint' : 'border-border text-text-subtle',
          );
          const body = (
            <>
              <span aria-hidden="true">{format.weekday(day, 'short')}</span>
              {done ? <Icon name="check" className="size-4" /> : <span aria-hidden="true">·</span>}
            </>
          );
          return (
            <li key={day}>
              {canMark ? (
                <button
                  type="button"
                  aria-label={name}
                  aria-pressed={done}
                  title={name}
                  onClick={() => mark.mutate({ day, done: !done })}
                  className={cn(look, 'cursor-pointer border-border-strong hover:border-mint')}
                >
                  {body}
                </button>
              ) : (
                <span role="img" aria-label={name} title={name} className={look}>
                  {body}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex-1 text-small text-text-muted">
        {streak.enabled ? (
          <>
            <p>
              {[
                t('Streaks_From', format.minutes(streak.firstAt)),
                streak.every > 0 && t(everyText(streak.every)),
                where,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {streak.target === 'channel' && !streak.channelName && (
              <p className="text-warn">{t('Streaks_NoChannel')}</p>
            )}
          </>
        ) : (
          <Badge>{t('Streaks_Off')}</Badge>
        )}
      </div>
      <Button
        variant={streak.doneToday ? 'secondary' : 'primary'}
        aria-pressed={streak.doneToday}
        onClick={() => mark.mutate({ day: page.today, done: !streak.doneToday })}
      >
        <Icon name="check" />
        {t(streak.doneToday ? 'Streaks_Done' : 'Streaks_MarkDone')}
      </Button>
    </Card>
  );
}
