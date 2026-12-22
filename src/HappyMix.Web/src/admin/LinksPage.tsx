import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { type LinkPreview, linkAccounts, type ScheduleChoice } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Button, Card } from '@/components/ui';
import { Block } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { Check, Empty, Field, inputClass, Loaded, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Note, PageHead } from './parts';

/** Accounts of one person, linked by an administrator. */
export function LinksPage() {
  const t = useText();
  const { queries, format } = useServer();
  const [linking, setLinking] = useState(false);
  return (
    <>
      <PageHead
        title={t('Page_LinkedAccounts')}
        lead={t('Lnk_Lead')}
        aside={
          !linking && (
            <Button variant="primary" onClick={() => setLinking(true)}>
              <Icon name="plus" />
              {t('Lnk_New')}
            </Button>
          )
        }
      />
      {linking && <Link close={() => setLinking(false)} />}
      <Loaded query={useQuery(queries.accountLinks)}>
        {(families) =>
          families.length === 0 ? (
            <Empty title={t('Lnk_None')} body={t('Lnk_NoneBody')} />
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2">
              {families.map((family) => (
                <li key={family.primaryId}>
                  <Card className="p-4">
                    <Account id={family.primaryId} hint={t('Lnk_Main')} />
                    <ul className="mt-3 space-y-3 border-l-2 border-border pl-4">
                      {family.alternates.map((link) => (
                        <li key={link.alternateId}>
                          <Account id={link.alternateId} hint={t('Rec_LinkedAt', format.date(link.linkedAt))} />
                        </li>
                      ))}
                    </ul>
                  </Card>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </>
  );
}

function Account({ id, hint }: { id: string; hint: string }) {
  const { person } = useServer();
  const { name, avatarUrl } = person(id);
  return (
    <div className="flex items-center gap-3">
      <Avatar id={id} name={name} url={avatarUrl} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{name}</span>
        <span className="block text-small text-text-subtle">{hint}</span>
      </span>
    </div>
  );
}

/** First the two accounts, then what changes. */
function Link({ close }: { close: () => void }) {
  const t = useText();
  const { queries, person } = useServer();
  const { data: people } = useQuery(queries.people);
  const [primary, setPrimary] = useState('');
  const [alternate, setAlternate] = useState('');
  const [checking, setChecking] = useState(false);
  const everyone = [...(people?.values() ?? [])].sort((one, other) => one.name.localeCompare(other.name));
  const select = (value: string, change: (id: string) => void, without: string) => (
    <select value={value} onChange={(event) => change(event.target.value)} className={inputClass}>
      <option value="">{t('Lnk_Choose')}</option>
      {everyone
        .filter(({ id }) => id !== without)
        .map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
    </select>
  );
  return (
    <div className="page-in mb-6">
      <Block title={checking ? t('Lnk_Step2', person(alternate).name, person(primary).name) : t('Lnk_Step1')}>
        {checking ? (
          <Changes primary={primary} alternate={alternate} back={() => setChecking(false)} close={close} />
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              setChecking(true);
            }}
          >
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={t('Lnk_MainAccount')} hint={t('Lnk_MainHint')}>
                {select(primary, setPrimary, alternate)}
              </Field>
              <Field label={t('Lnk_OtherAccount')} hint={t('Lnk_OtherHint')}>
                {select(alternate, setAlternate, primary)}
              </Field>
            </div>
            <div className="flex gap-2">
              <Button type="submit" variant="primary" disabled={!primary || !alternate}>
                {t('Lnk_Check')}
              </Button>
              <Button onClick={close}>{t('Cancel')}</Button>
            </div>
          </form>
        )}
      </Block>
    </div>
  );
}

function Changes({
  primary,
  alternate,
  back,
  close,
}: {
  primary: string;
  alternate: string;
  back: () => void;
  close: () => void;
}) {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.linkPreview(primary, alternate));
  if (query.isError)
    return (
      <div className="space-y-3">
        <Note tone="warn">{query.error.message || t('Error_Block')}</Note>
        <Button onClick={back}>{t('Lnk_Back')}</Button>
      </div>
    );
  return <Loaded query={query}>{(preview) => <Preview preview={preview} back={back} close={close} />}</Loaded>;
}

function Preview({ preview, back, close }: { preview: LinkPreview; back: () => void; close: () => void }) {
  const t = useText();
  const { server, person, format } = useServer();
  const [weekly, setWeekly] = useState<Record<string, ScheduleChoice>>({});
  const [windows, setWindows] = useState<Record<string, ScheduleChoice>>({});
  const [agreed, setAgreed] = useState(false);
  const main = person(preview.primaryId).name;
  const other = person(preview.alternateId).name;
  const link = useChange({
    send: async () => {
      const { data } = await linkAccounts({
        path: { guildId: server.id },
        body: {
          primaryId: preview.primaryId,
          alternateId: preview.alternateId,
          weekly,
          windows,
          acknowledge: agreed,
        },
        throwOnError: true,
      });
      if (data.rolesFailed) toast.warning(t('Lnk_RolesFailed'));
    },
    done: () => t('Lnk_Done', other, main),
    after: close,
    refresh: [['account-links'], ['people'], ['groups'], ['plan'], ['home'], ['settings', 'members']],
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
        <Button variant="primary" disabled={!ready || link.isPending} onClick={() => link.mutate()}>
          {t('Lnk_Link')}
        </Button>
        <Button onClick={back}>{t('Lnk_Back')}</Button>
      </div>
    </div>
  );
}
