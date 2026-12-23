import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import type { PlanBoard } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Button, Card, IconButton } from '@/components/ui';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { useServer } from '@/shell/ServerContext';
import { DayRow, DayScale, Legend } from './DayRow';
import { DayStrip, Empty, Loaded } from './parts';
import { freeByHour } from './spans';
import { MemberVoiceSheet } from './VoiceCard';

/** When everyone on the server is free, day by day. Shown under Availability and under Members. */
export function Everyone() {
  const { queries, format } = useServer();
  const today = format.dateOf(new Date());
  const [date, setDate] = useState(today);
  const query = useQuery({ ...queries.board({}, date), placeholderData: (old) => old });
  return (
    <>
      <DayStrip from={today} value={date} onChange={setDate} />
      <Loaded query={query} skeleton="h-96">
        {(board) => <Board board={board} date={date} />}
      </Loaded>
    </>
  );
}

function Board({ board, date }: { board: PlanBoard; date: string }) {
  const t = useText();
  const navigate = useNavigate();
  const { server, session, person, format } = useServer();
  const [member, setMember] = useState<string>();
  const [open, setOpen] = useState(false);
  const rank = (row: PlanBoard['rows'][number]) =>
    row.userId === session.userId ? 2 : row.spans.length > 0 || row.events.length > 0 ? 1 : 0;
  const rows = board.rows.toSorted(
    (a, b) => rank(b) - rank(a) || person(a.userId).name.localeCompare(person(b.userId).name),
  );
  const shown = rows.filter((row) => rank(row) > 0);
  const quiet = rows.length - shown.length;
  const counts = freeByHour(board.rows);
  const past = board.date === board.today ? format.hourNow() : -1;
  const left = counts.map((count, hour) => (hour > past ? count : 0));
  const best = left.indexOf(Math.max(...left));
  const most = left[best] ?? 0;
  const plan = (hour: number) =>
    void navigate({
      to: '/servers/$serverId/events/new',
      params: { serverId: server.id },
      search: { date, from: hour * 60 },
    });
  if (shown.length <= 1 && most === 0) return <Empty title={t('Board_EmptyTitle')} body={t('Board_EmptyBody')} />;
  return (
    <Card className="p-4 md:p-5">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="min-w-48 flex-1 text-heading font-semibold">
          {most > 0 ? t('Board_Best', format.minutes(best * 60), most) : t('Board_NobodyLeft')}
        </h2>
        {most > 0 && (
          <Button variant="primary" onClick={() => plan(best)}>
            {t('Board_Plan', format.minutes(best * 60))}
          </Button>
        )}
      </div>
      {shown.map((row) => {
        const { name, avatarUrl } = person(row.userId);
        const me = row.userId === session.userId;
        const show = () => {
          setMember(row.userId);
          setOpen(true);
        };
        return (
          <DayRow
            key={row.userId}
            label={
              <button
                type="button"
                onClick={show}
                className="flex min-h-9 min-w-0 items-center gap-2 rounded-control text-left hover:underline"
              >
                <Avatar id={row.userId} name={name} url={avatarUrl} className="size-7 max-md:hidden" />
                {me ? (
                  <span className="truncate text-small">{t('Plan_You')}</span>
                ) : (
                  <PersonName id={row.userId} className="text-small" />
                )}
              </button>
            }
            spans={row.spans}
            events={row.events}
            onHour={plan}
            action={
              <IconButton label={t('Board_VoiceOf', name)} onClick={show} className="max-md:border-transparent">
                <Icon name="voice" />
              </IconButton>
            }
          />
        );
      })}
      <DayScale actions />
      <Legend kinds={['free', 'maybe', 'doNotDisturb', 'voice', 'event']}>
        <span>{t('Hours_Zone', board.timeZone)}</span>
      </Legend>
      <p className="mt-2 text-small text-text-subtle">
        {t('Board_Hint')} {quiet > 0 && t.count('Board_NoHours', quiet)}
      </p>
      {member && <MemberVoiceSheet memberId={member} open={open} close={() => setOpen(false)} />}
    </Card>
  );
}
