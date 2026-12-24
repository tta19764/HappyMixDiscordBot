import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import { type LinkPreview, linkAccounts, type ScheduleChoice } from '@/api/generated';
import { useChange } from '../changes';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Button, Icon, Loaded, Section, Segments, Toggle, Txt } from '../ui';
import { Note, PersonSelect } from './parts';

/** First the two accounts, then what changes. */
export function LinkAccounts({ first, close }: { first: { primary?: string; alternate?: string }; close: () => void }) {
  const t = useText();
  const { queries, person } = useServer();
  const { data: people } = useQuery(queries.people);
  const [primary, setPrimary] = useState(first.primary ?? '');
  const [alternate, setAlternate] = useState(first.alternate ?? '');
  const [checking, setChecking] = useState(false);
  const everyone = [...(people?.values() ?? [])];
  if (checking)
    return (
      <Section title={t('Lnk_Step2', person(alternate).name, person(primary).name)}>
        <Changes primary={primary} alternate={alternate} back={() => setChecking(false)} close={close} />
      </Section>
    );
  return (
    <Section title={t('Lnk_Step1')}>
      <PersonSelect
        label={t('Lnk_MainAccount')}
        hint={t('Lnk_MainHint')}
        value={primary}
        people={everyone.filter(({ id }) => id !== alternate)}
        onChange={setPrimary}
      />
      <PersonSelect
        label={t('Lnk_OtherAccount')}
        hint={t('Lnk_OtherHint')}
        value={alternate}
        people={everyone.filter(({ id }) => id !== primary)}
        onChange={setAlternate}
      />
      <Button kind="primary" disabled={!primary || !alternate} onPress={() => setChecking(true)}>
        {t('Lnk_Check')}
      </Button>
      <Button onPress={close}>{t('Cancel')}</Button>
    </Section>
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
      <>
        <Note tone="warn">{query.error.message || t('Error_Block')}</Note>
        <Button onPress={back}>{t('Lnk_Back')}</Button>
      </>
    );
  return <Loaded query={query}>{(preview) => <LinkChanges preview={preview} after={close} back={back} />}</Loaded>;
}

/** What linking two accounts changes, with the choices it needs first. */
function LinkChanges({ preview, after, back }: { preview: LinkPreview; after: () => void; back: () => void }) {
  const t = useText();
  const colors = useColors();
  const { server, person, format } = useServer();
  const [weekly, setWeekly] = useState<Record<string, ScheduleChoice>>({});
  const [windows, setWindows] = useState<Record<string, ScheduleChoice>>({});
  const [agreed, setAgreed] = useState(false);
  const { primaryId, alternateId } = preview;
  const main = person(primaryId).name;
  const other = person(alternateId).name;
  const link = useChange<void, { data: { rolesFailed: boolean } }>({
    send: () =>
      linkAccounts({
        path: { guildId: server.id },
        body: { primaryId, alternateId, weekly, windows, acknowledge: agreed },
        throwOnError: true,
      }),
    done: (_, { data }) =>
      [t('Lnk_Done', other, main), data.rolesFailed && t('Lnk_RolesFailed')].filter(Boolean).join(' '),
    after,
    parts: [['account-links'], ['my-accounts'], ['people'], ['groups'], ['plan'], ['home'], ['settings', 'members']],
  });
  const ready =
    preview.weeklyConflicts.every(({ day }) => weekly[day]) &&
    preview.windowConflicts.every(({ alternate }) => windows[alternate.id]) &&
    (agreed || preview.organizedByAlternate.length === 0);
  const list = (names: string[]) => names.join(', ');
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
  const options: { value: ScheduleChoice; label: string }[] = [
    { value: 'keepPrimary', label: main },
    { value: 'keepAlternate', label: other },
  ];
  const times = (items: { start: string; end: string }[]) =>
    items.map((item) => `${item.start.slice(0, 5)}–${item.end.slice(0, 5)}`).join(', ');
  const dates = (items: { start: string; end: string }[]) =>
    items.map((item) => `${format.moment(item.start)} – ${format.moment(item.end)}`).join(', ');
  const conflict = (key: string, title: string, own: string, others: string, choice: ReactNode) => (
    <View key={key} style={{ gap: 8, padding: 12, borderWidth: 1, borderRadius: 12, borderColor: colors.border }}>
      <Txt bold>{title}</Txt>
      <Txt size="small" tone="muted">{`${main}: ${own}\n${other}: ${others}`}</Txt>
      <Txt size="small">{t('Lnk_Whose', title)}</Txt>
      {choice}
    </View>
  );
  return (
    <>
      {facts.map((fact) => (
        <View key={fact} style={{ flexDirection: 'row', gap: 10 }}>
          <Icon name="check" size={18} color={colors.mint} />
          <Txt style={{ flex: 1 }}>{fact}</Txt>
        </View>
      ))}
      {preview.weeklyConflicts.length + preview.windowConflicts.length > 0 && <Txt bold>{t('Lnk_Conflicts')}</Txt>}
      {preview.weeklyConflicts.map(({ day, primary, alternate }) =>
        conflict(
          day,
          format.weekdayName(day),
          times(primary),
          times(alternate),
          <Segments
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
            value={windows[alternate.id]}
            options={options}
            onChange={(value) => setWindows({ ...windows, [alternate.id]: value })}
          />,
        ),
      )}
      {preview.organizedByAlternate.length > 0 && (
        <Toggle
          label={t('Lnk_Organizer', main, list(preview.organizedByAlternate))}
          value={agreed}
          onChange={setAgreed}
        />
      )}
      <Button kind="primary" busy={link.isPending} disabled={!ready} onPress={() => link.mutate()}>
        {t('Lnk_Link')}
      </Button>
      <Button onPress={back}>{t('Lnk_Back')}</Button>
    </>
  );
}
