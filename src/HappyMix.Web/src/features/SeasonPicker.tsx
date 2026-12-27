import { useNavigate } from '@tanstack/react-router';
import { Note } from '@/admin/parts';
import type { SeasonBefore, SeasonChoice } from '@/api/generated';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { inputClass } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { chosenSeason, readSeason, type SeasonNumbers, seasonChanges, seasonNotes, seasonOptions } from './seasons';

/** Which FACEIT season the page shows. The choice goes into the address. */
export function SeasonPicker({
  choice,
  asked = chosenSeason(choice),
  className,
}: {
  choice: SeasonChoice;
  /** What the address says: it is ahead of the page while another season loads. */
  asked?: ReturnType<typeof chosenSeason>;
  className?: string;
}) {
  const t = useText();
  const { format } = useServer();
  const navigate = useNavigate();
  const options = seasonOptions(t, format, choice);
  const value = options.some((option) => option.value === String(asked)) ? String(asked) : String(chosenSeason(choice));
  return (
    <select
      aria-label={t('Season_Label')}
      value={value}
      onChange={(event) =>
        void navigate({
          to: '.',
          search: (now) => ({ ...now, season: readSeason(event.target.value) }),
          replace: true,
          resetScroll: false,
        })
      }
      className={cn(inputClass, 'w-auto max-w-full max-sm:w-full', className)}
    >
      {options.map(({ value: season, label, dates }) => (
        <option key={season} value={season}>
          {dates ? `${label} · ${dates}` : label}
        </option>
      ))}
    </select>
  );
}

/** How much of the season is saved, and whose seasons these are. */
export function SeasonNotes({ choice }: { choice: SeasonChoice }) {
  const t = useText();
  const { format } = useServer();
  const { about, missing } = seasonNotes(t, format, choice);
  return (
    <>
      {missing && <Note>{missing}</Note>}
      <p className="text-small text-text-subtle">{about}</p>
    </>
  );
}

/** Someone's numbers against their season before. */
export function SeasonChanges({ now, before }: { now: SeasonNumbers; before: SeasonBefore }) {
  const t = useText();
  const { format } = useServer();
  return (
    <div className="text-small">
      <p className="text-text-subtle">
        {t('Season_Compared', before.season)} ({t.count('Stat_Games', before.games)})
      </p>
      <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5">
        {seasonChanges(t, format, now, before).map(({ key, name, value, text }) => (
          <span key={key} className="whitespace-nowrap">
            <span className="text-text-muted">{name}</span>{' '}
            <b className={cn('font-semibold tabular-nums', value > 0 && 'text-mint')}>{text}</b>
          </span>
        ))}
        {before.elo !== null && (
          <span className="whitespace-nowrap text-text-muted">{t('Season_EloThen', format.number(before.elo))}</span>
        )}
      </p>
    </div>
  );
}
