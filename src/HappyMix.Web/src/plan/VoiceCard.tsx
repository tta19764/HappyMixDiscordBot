import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  acceptVoiceSuggestion,
  type DayOfWeek,
  dismissVoiceSuggestion,
  type MyWeek,
  saveMyWeek,
  type VoiceMap,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { HourScale } from './HourPicker';
import { inputClass, Loaded, useChange } from './parts';
import { WorkHours } from './WorkHours';

const hoursRefresh = [
  ['plan', 'voice'],
  ['plan', 'hours'],
  ['home', 'free'],
];

/** Average time in voice for every hour of the week, bluer for more; usual hours are underlined. */
export function HeatMap({ map }: { map: VoiceMap }) {
  const t = useText();
  const { format } = useServer();
  const [at, setAt] = useState<{ day: DayOfWeek; hour: number; minutes: number }>();
  const row = 'grid grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-1.5';
  return (
    <div>
      {map.days.map(({ day, minutes, usual }) => {
        const hours = usual.flatMap((on, hour) => (on ? [format.minutes(hour * 60)] : []));
        return (
          <div key={day} className={cn(row, 'py-px')}>
            <span className="text-small text-text-muted">{format.weekday(day, 'short')}</span>
            <div
              role="img"
              aria-label={`${format.weekday(day)}: ${hours.length > 0 ? t('Voice_UsualAt', format.list(hours)) : t('Voice_NoUsual')}`}
              className="grid h-6 grid-cols-24 gap-px md:gap-0.5"
            >
              {minutes.map((value, hour) => {
                const show = () => setAt({ day, hour, minutes: value });
                return (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: the index is the hour.
                    key={hour}
                    onPointerEnter={show}
                    onPointerDown={show}
                    className={cn(
                      'rounded-[2px] hover:outline-2 hover:outline-text',
                      usual[hour] && 'shadow-[inset_0_-3px_var(--hm-text)]',
                    )}
                    style={heat(value / 60)}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
      <div className={row}>
        <span />
        <HourScale />
      </div>
      <p className="mt-2 min-h-4.5 text-small text-text-muted">
        {at
          ? t(
              'Voice_At',
              format.weekday(at.day),
              `${format.minutes(at.hour * 60)}–${format.minutes(at.hour * 60 + 60)}`,
              at.minutes,
            )
          : t('Voice_Point')}
      </p>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-small text-text-subtle">
        <Key share={0.15}>{t('Voice_Little')}</Key>
        <Key share={1}>{t('Voice_Whole')}</Key>
        <Key share={0.6} usual>
          {t('Voice_Usual')}
        </Key>
      </p>
    </div>
  );
}

const heat = (share: number) => ({
  background: `color-mix(in srgb, var(--hm-inherit) ${Math.round(share * 100)}%, var(--hm-surface-2))`,
});

const Key = ({ share, usual, children }: { share: number; usual?: boolean; children: string }) => (
  <span className="flex items-center gap-1.5">
    <span
      className={cn('size-3.5 rounded-[2px]', usual && 'shadow-[inset_0_-3px_var(--hm-text)]')}
      style={heat(share)}
    />
    {children}
  </span>
);

/** What the map is made of, and who sees it. */
function About({ map }: { map: VoiceMap }) {
  const t = useText();
  const seenBy = map.steady ? 'Voice_Steady' : map.isOwner ? 'Voice_NotSteady' : 'Voice_NotSteadyOther';
  return (
    <p className="text-small text-text-subtle">
      {map.hasData
        ? `${t('Voice_Collected', map.daysCollected, map.hoursCollected)} ${t(seenBy)}`
        : t('Voice_NotEnough', map.daysNeeded, map.hoursNeeded, map.daysCollected, map.hoursCollected)}
    </p>
  );
}

/** The voice map under the usual week, so that the two can be compared. Administrators can look at anyone's. */
export function VoiceCard() {
  const t = useText();
  const { server, session, queries, person } = useServer();
  const { data: people } = useQuery(queries.people);
  const [member, setMember] = useState('');
  const mine = useQuery(queries.voiceMap());
  const shown = useQuery(queries.voiceMap(member || undefined));
  const others = [...(people?.values() ?? [])]
    .filter((other) => other.id !== session.userId)
    .toSorted((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="mb-3.5 flex flex-wrap items-start gap-x-4 gap-y-3">
          <div className="min-w-56 flex-1 space-y-0.5">
            <h2 className="text-heading font-semibold">
              {member ? t('Voice_TitleOf', person(member).name) : t('Voice_Title')}
            </h2>
            {shown.data && <About map={shown.data} />}
          </div>
          {server.administrator && (
            <select
              aria-label={t('Voice_Whose')}
              title={t('Voice_Whose')}
              value={member}
              onChange={(event) => setMember(event.target.value)}
              className={cn(inputClass, 'md:w-56')}
            >
              <option value="">{t('Voice_Mine')}</option>
              {others.map((other) => (
                <option key={other.id} value={other.id}>
                  {other.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <Loaded query={shown} skeleton="h-56">
          {(map) => <HeatMap map={map} />}
        </Loaded>
      </Card>
      {mine.data && <WorkHours map={mine.data} />}
    </div>
  );
}

/** Offers to take the usual week from the hours in voice. */
export function VoiceSuggestion({ week }: { week: MyWeek }) {
  const t = useText();
  const { server, queries, format } = useServer();
  const { data: map } = useQuery(queries.voiceMap());
  const path = { guildId: server.id };
  const accept = useChange({
    send: () => acceptVoiceSuggestion({ path, throwOnError: true }),
    done: 'Voice_DoneAccept',
    undo: () => () => saveMyWeek({ path, body: { days: week.days }, throwOnError: true }),
    refresh: hoursRefresh,
  });
  const dismiss = useChange({
    send: () => dismissVoiceSuggestion({ path, throwOnError: true }),
    refresh: hoursRefresh,
  });
  if (!map || map.suggested.length === 0) return null;
  const busy = accept.isPending || dismiss.isPending;
  return (
    <Card className="mb-4 flex flex-wrap items-center gap-4 p-5">
      <Icon name="voice" className="text-inherit" />
      <div className="min-w-56 flex-1">
        <h2 className="font-semibold">{t('Voice_SuggestTitle')}</h2>
        <p className="mt-0.5 text-small text-text-muted">
          {map.suggested.map((range) => `${format.weekday(range.day, 'short')} ${range.start}–${range.end}`).join(', ')}
          {'. '}
          {t('Voice_SuggestBody')}
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="primary" disabled={busy} onClick={() => accept.mutate()}>
          {t('Voice_Accept')}
        </Button>
        <Button disabled={busy} onClick={() => dismiss.mutate()}>
          {t('Voice_NotNow')}
        </Button>
      </div>
    </Card>
  );
}

/** Someone's voice map. The server shows it once it is steady; the reason comes from there otherwise. */
export function MemberVoiceSheet({ memberId, open, close }: { memberId: string; open: boolean; close: () => void }) {
  const t = useText();
  const { session, queries, person } = useServer();
  const query = useQuery({ ...queries.voiceMap(memberId), enabled: open, retry: false });
  const me = memberId === session.userId;
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={me ? t('Voice_Title') : t('Voice_TitleOf', person(memberId).name)}
    >
      <Loaded query={query}>
        {(map) =>
          map.hasData ? (
            <>
              <div className="mb-4">
                <About map={map} />
              </div>
              <HeatMap map={map} />
              <p className="mt-4 text-small text-text-subtle">{t('Voice_Privacy')}</p>
            </>
          ) : (
            <About map={map} />
          )
        }
      </Loaded>
    </Sheet>
  );
}
