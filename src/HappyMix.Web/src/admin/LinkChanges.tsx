import { type ReactNode, useState } from 'react';
import type { LinkPreview, ScheduleChoice } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui';
import { useText } from '@/lib/useText';
import { Check, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

export interface LinkChoices {
  weekly: Record<string, ScheduleChoice>;
  windows: Record<string, ScheduleChoice>;
  acknowledge: boolean;
}

/** What linking two accounts changes, with the choices it needs first. */
export function LinkChanges({
  preview,
  send,
  after,
  back,
  backLabel,
}: {
  preview: LinkPreview;
  send: (choices: LinkChoices) => Promise<unknown>;
  after: () => void;
  back: () => void;
  backLabel: string;
}) {
  const t = useText();
  const { person, format } = useServer();
  const [weekly, setWeekly] = useState<Record<string, ScheduleChoice>>({});
  const [windows, setWindows] = useState<Record<string, ScheduleChoice>>({});
  const [agreed, setAgreed] = useState(false);
  const main = person(preview.primaryId).name;
  const other = person(preview.alternateId).name;
  const link = useChange({
    send: () => send({ weekly, windows, acknowledge: agreed }),
    done: () => t('Lnk_Done', other, main),
    after,
    refresh: [['account-links'], ['my-accounts'], ['people'], ['groups'], ['plan'], ['home'], ['settings', 'members']],
  });
  const ready =
    preview.weeklyConflicts.every(({ day }) => weekly[day]) &&
    preview.windowConflicts.every(({ alternate }) => windows[alternate.id]) &&
    (agreed || preview.organizedByAlternate.length === 0);
  const list = (names: string[]) => format.list(names);
  const facts = [
    preview.sharedGroups.length > 0 && t('Lnk_SharedGroups', list(preview.sharedGroups)),
    preview.groupsFromAlternate.length > 0 && t('Lnk_GroupsMove', main, list(preview.groupsFromAlternate)),
    preview.groupsFromPrimary.length > 0 && t('Lnk_GroupsMove', other, list(preview.groupsFromPrimary)),
    preview.mergedInvitations.length > 0 && t('Lnk_Invitations', list(preview.mergedInvitations)),
    preview.weeklyDaysMoved + preview.windowsMoved > 0 && t('Lnk_Hours', preview.weeklyDaysMoved, preview.windowsMoved),
    preview.duplicatesMerged > 0 && t('Lnk_Duplicates', preview.duplicatesMerged),
    t('Lnk_NoPermissions'),
    t('Lnk_NothingLost'),
  ].filter((fact) => fact !== false);
  const options = [
    { value: 'keepPrimary', label: main },
    { value: 'keepAlternate', label: other },
  ] as const;
  const times = (items: { start: string; end: string }[]) =>
    items.map((item) => `${item.start.slice(0, 5)}–${item.end.slice(0, 5)}`).join(', ');
  const dates = (items: { start: string; end: string }[]) =>
    items.map((item) => `${format.moment(item.start)} – ${format.moment(item.end)}`).join(', ');
  const conflict = (key: string, title: string, own: string, others: string, choice: ReactNode) => (
    <div key={key} className="rounded-card border border-border p-3">
      <p className="font-medium">{title}</p>
      <p className="mb-2 text-small text-text-muted">
        {main}: {own} · {other}: {others}
      </p>
      {choice}
    </div>
  );
  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {facts.map((fact) => (
          <li key={fact} className="flex gap-3">
            <Icon name="check" className="mt-0.5 shrink-0 text-mint" />
            <span>{fact}</span>
          </li>
        ))}
      </ul>
      {preview.weeklyConflicts.length + preview.windowConflicts.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-medium">{t('Lnk_Conflicts')}</h3>
          {preview.weeklyConflicts.map(({ day, primary, alternate }) =>
            conflict(
              day,
              format.weekday(day),
              times(primary),
              times(alternate),
              <Segments
                label={t('Lnk_Whose', format.weekday(day))}
                value={weekly[day]}
                options={options}
                onChange={(value) => setWeekly({ ...weekly, [day]: value })}
              />,
            ),
          )}
          {preview.windowConflicts.map(({ alternate, primary }) =>
            conflict(
              alternate.id,
              format.shortDate(alternate.start),
              dates(primary),
              dates([alternate]),
              <Segments
                label={t('Lnk_Whose', format.shortDate(alternate.start))}
                value={windows[alternate.id]}
                options={options}
                onChange={(value) => setWindows({ ...windows, [alternate.id]: value })}
              />,
            ),
          )}
        </div>
      )}
      {preview.organizedByAlternate.length > 0 && (
        <Check
          label={t('Lnk_Organizer', main, list(preview.organizedByAlternate))}
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
        />
      )}
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <Button variant="primary" busy={link.isPending} disabled={!ready} onClick={() => link.mutate()}>
          {t('Lnk_Link')}
        </Button>
        <Button onClick={back}>{backLabel}</Button>
      </div>
    </div>
  );
}
