import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import {
  addCelebration,
  addVacation,
  type CalendarRelease,
  type CalendarView,
  type CelebrationCard,
  type CelebrationKind,
  removeCelebration,
  removeVacation,
  saveCelebration,
  saveVacation,
  showCelebration,
  type VacationCard,
} from '@/api/generated';
import {
  calendarParts,
  dotsOf,
  type Entry,
  entriesIn,
  entriesOn,
  foldReleases,
  pickedDate,
  weeksOf,
} from '@/calendar/days';
import { inLanguage, releaseKinds, whatOf } from '@/calendar/releases';
import type { IconName } from '@/components/icons';
import { useChange } from '../../src/changes';
import { noon } from '../../src/format';
import { DateField, MonthGrid } from '../../src/MonthGrid';
import { useServer, useText } from '../../src/server';
import { setReleases, useSettings } from '../../src/session';
import type { T, TextKey } from '../../src/text';
import { useColors } from '../../src/theme';
import {
  type Action,
  BackButton,
  Badge,
  Button,
  Card,
  Empty,
  Icon,
  Input,
  Loaded,
  Menu,
  PersonRow,
  Rows,
  Screen,
  Segments,
  Sheet,
  Toggle,
  type Tone,
  Txt,
  toneColor,
} from '../../src/ui';

const views = {
  month: 'Calendar_Month',
  celebrations: 'Calendar_Celebrations',
  vacations: 'Calendar_Vacations',
} as const;
type Shown = keyof typeof views;

const kinds: Record<CelebrationKind, [label: TextKey, tone: Tone, icon: IconName]> = {
  ukrainian: ['Calendar_KindUkrainian', 'warn', 'flag'],
  international: ['Calendar_KindInternational', 'info', 'globe'],
  own: ['Calendar_KindOwn', 'good', 'star'],
};

/** HappyMix's own celebrations have texts; added ones have what was typed. */
const nameOf = (t: T, { id, name }: CelebrationCard) => name ?? t(`Day_${id}` as TextKey);
const aboutOf = (t: T, { id, name, about }: CelebrationCard) =>
  name === null ? t(`DayAbout_${id}` as TextKey) : about;

const lookOf = (entry: Entry): [label: TextKey, tone: Tone, icon: IconName] =>
  entry.type === 'celebration'
    ? kinds[entry.celebration.kind]
    : entry.type === 'birthday'
      ? ['Calendar_Birthday', 'bad', 'cake']
      : entry.type === 'release'
        ? [releaseKinds[entry.release.kind] ?? 'Watch_Film', 'plain', 'clips']
        : ['Calendar_Vacation', 'plain', 'sun'];

const nothing: CalendarRelease[] = [];

export default function Calendar() {
  const t = useText();
  const [view, setView] = useState<Shown>('month');
  const { queries, format } = useServer();
  const today = format.dateOf(new Date());
  const [month, setMonth] = useState(today.slice(0, 7));
  const weeks = weeksOf(month);
  const [from = month, to = month] = [weeks[0]?.[0], weeks.at(-1)?.at(-1)];
  const days = useQuery({ ...queries.calendar(from, to), enabled: view === 'month' });
  const { releases: withReleases, language } = useSettings();
  const releases = useQuery({
    ...queries.calendarReleases(from, to),
    enabled: view === 'month' && withReleases,
  });
  const celebrations = useQuery({ ...queries.celebrations, enabled: view === 'celebrations' });
  const vacations = useQuery({ ...queries.vacations, enabled: view === 'vacations' });
  const again = {
    month: () => Promise.all([days.refetch(), withReleases && releases.refetch()]),
    celebrations: celebrations.refetch,
    vacations: vacations.refetch,
  };
  return (
    <Screen onRefresh={again[view]}>
      <BackButton to="/more" />
      <Txt size="title">{t('Calendar_Title')}</Txt>
      <Segments
        value={view}
        onChange={setView}
        options={(Object.keys(views) as Shown[]).map((value) => ({ value, label: t(views[value]) }))}
      />
      {view === 'month' && (
        <>
          <Toggle
            label={t('Calendar_Releases')}
            hint={t('Calendar_ReleasesHint')}
            value={withReleases}
            onChange={setReleases}
          />
          {withReleases && releases.isError && <Loaded query={releases}>{() => null}</Loaded>}
          <Month
            data={days.data}
            query={days}
            releases={withReleases && releases.data ? inLanguage(releases.data, language) : nothing}
            month={month}
            setMonth={setMonth}
          />
        </>
      )}
      {view === 'celebrations' && <Loaded query={celebrations}>{(list) => <Celebrations list={list} />}</Loaded>}
      {view === 'vacations' && (
        <Loaded query={vacations}>{(list) => <Vacations today={list.today} vacations={list.vacations} />}</Loaded>
      )}
    </Screen>
  );
}

function Month({
  data,
  query,
  releases,
  month,
  setMonth,
}: {
  data: CalendarView | undefined;
  query: Parameters<typeof Loaded<CalendarView>>[0]['query'];
  releases: CalendarRelease[];
  month: string;
  setMonth: (month: string) => void;
}) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const [day, setDay] = useState<string>();
  return (
    <>
      <Card style={{ padding: 8 }}>
        <MonthGrid
          month={month}
          onMonth={(next) => {
            setMonth(next);
            setDay(undefined);
          }}
          value={day}
          onPick={(date) => setDay(date === day ? undefined : date)}
          label={(date) => {
            const count = data ? entriesOn(data, date, releases).length : 0;
            const full = format.fullDay(noon(date));
            return count ? t('Calendar_OnDay', full, count) : full;
          }}
        >
          {(date) => (
            <View style={{ flexDirection: 'row', gap: 3, height: 6 }}>
              {data &&
                dotsOf(entriesOn(data, date, releases)).map((entry) => (
                  <View
                    key={entry.key}
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      // What comes out is the reader's own: a ring instead of a dot.
                      ...(entry.type === 'release'
                        ? { borderWidth: 1, borderColor: colors.text }
                        : { backgroundColor: toneColor(colors, lookOf(entry)[1]) }),
                    }}
                  />
                ))}
            </View>
          )}
        </MonthGrid>
      </Card>
      {day && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <Txt size="heading" style={{ flexGrow: 1 }}>
            {format.fullDay(noon(day))}
          </Txt>
          <Button onPress={() => setDay(undefined)}>{t('Calendar_WholeMonth')}</Button>
        </View>
      )}
      <Loaded query={query}>
        {(view) => {
          const entries = day ? entriesOn(view, day, releases) : foldReleases(entriesIn(view, month, releases));
          return entries.length === 0 ? (
            <Empty title={t(day ? 'Calendar_NothingDay' : 'Calendar_NothingMonth')} />
          ) : (
            <Rows>
              {entries.map((entry) =>
                entry.type === 'more' ? (
                  <View key={entry.key} style={{ padding: 14 }}>
                    <Button onPress={() => setDay(entry.date)}>{t('Calendar_MoreReleases', entry.count)}</Button>
                  </View>
                ) : (
                  <EntryRow key={entry.key} entry={entry} dated={!day} />
                ),
              )}
            </Rows>
          );
        }}
      </Loaded>
    </>
  );
}

function EntryRow({ entry, dated }: { entry: Entry; dated: boolean }) {
  const t = useText();
  const colors = useColors();
  const { person, format } = useServer();
  const [label, tone, icon] = lookOf(entry);
  const url = entry.type === 'release' ? entry.release.url : null;
  const title =
    entry.type === 'celebration'
      ? nameOf(t, entry.celebration)
      : entry.type === 'release'
        ? entry.release.title
        : person(entry.type === 'birthday' ? entry.userId : entry.vacation.userId).name;
  const note =
    entry.type === 'celebration'
      ? aboutOf(t, entry.celebration)
      : entry.type === 'vacation'
        ? [format.range(entry.vacation.from, entry.vacation.to), entry.vacation.note].filter(Boolean).join(' · ')
        : entry.type === 'release'
          ? [whatOf(t, entry.release), entry.release.at && format.time(entry.release.at)].filter(Boolean).join(' · ')
          : null;
  return (
    <View style={{ flexDirection: 'row', gap: 12, padding: 14 }}>
      {dated && (
        <View style={{ width: 58 }}>
          <Txt size="small" bold>
            {format.dayShortMonth(noon(entry.date))}
          </Txt>
          <Txt size="caption" tone="subtle">
            {format.shortWeekday(entry.date)}
          </Txt>
        </View>
      )}
      {entry.type === 'release' ? (
        <View
          style={{
            borderWidth: 1,
            borderColor: colors.borderStrong,
            borderRadius: 6,
            padding: 3,
            // The frame is wider than a bare icon; the titles stay in one line.
            marginHorizontal: -2,
            alignSelf: 'flex-start',
          }}
        >
          <Icon name={icon} size={16} color={colors.text} />
        </View>
      ) : (
        <Icon name={icon} color={toneColor(colors, tone)} />
      )}
      <View style={{ flex: 1, gap: 4 }}>
        {url ? (
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(url)}>
            <Txt bold>{title}</Txt>
          </Pressable>
        ) : (
          <Txt bold>{title}</Txt>
        )}
        <Badge tone={tone}>{t(label)}</Badge>
        {note ? (
          <Txt size="small" tone="muted">
            {note}
          </Txt>
        ) : null}
        {entry.type === 'release' && <Lists release={entry.release} />}
      </View>
    </View>
  );
}

/** The lists a title is on; each one opens. */
function Lists({ release }: { release: CalendarRelease }) {
  const t = useText();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {release.lists.map(({ groupId, name }) => (
        <Pressable
          key={groupId}
          accessibilityRole="link"
          hitSlop={8}
          onPress={() =>
            router.push(
              name === null
                ? { pathname: '/me', params: { tab: 'watchlist' } }
                : { pathname: '/group/[id]', params: { id: groupId, tab: 'watchlist' } },
            )
          }
        >
          <Txt size="small" tone="subtle" style={{ textDecorationLine: 'underline' }}>
            {name ?? t('Prof_Watchlist')}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}

function Celebrations({ list }: { list: CelebrationCard[] }) {
  const t = useText();
  const [kind, setKind] = useState<CelebrationKind | 'all'>('all');
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<CelebrationCard | 'new'>();
  const search = text.trim().toLocaleLowerCase();
  const found = list.filter(
    (item) => (kind === 'all' || item.kind === kind) && nameOf(t, item).toLocaleLowerCase().includes(search),
  );
  return (
    <>
      <Txt tone="muted">{t('Calendar_CelebrationsLead')}</Txt>
      <Button kind="primary" icon="plus" onPress={() => setEditing('new')}>
        {t('Calendar_AddCelebration')}
      </Button>
      <Input label={t('Calendar_Search')} value={text} onChangeText={setText} />
      <Segments
        value={kind}
        onChange={setKind}
        options={[
          { value: 'all', label: t('Calendar_All') },
          { value: 'ukrainian', label: t('Calendar_Ukrainian') },
          { value: 'international', label: t('Calendar_International') },
          { value: 'own', label: t('Calendar_Own') },
        ]}
      />
      {found.length === 0 ? (
        <Empty title={t(kind === 'own' && !search ? 'Calendar_NoOwn' : 'Calendar_NothingFound')} />
      ) : (
        <Rows>
          {found.map((item) => (
            <CelebrationRow key={item.id} item={item} onEdit={() => setEditing(item)} />
          ))}
        </Rows>
      )}
      {editing && (
        <EditCelebration celebration={editing === 'new' ? undefined : editing} close={() => setEditing(undefined)} />
      )}
    </>
  );
}

function CelebrationRow({ item, onEdit }: { item: CelebrationCard; onEdit: () => void }) {
  const t = useText();
  const { server, queries, person, format } = useServer();
  const name = nameOf(t, item);
  const about = aboutOf(t, item);
  const [label, tone] = kinds[item.kind];
  const path = { guildId: server.id, id: item.id };
  const turn = useChange<boolean>({
    parts: calendarParts,
    send: (shown) => showCelebration({ path, body: { shown }, throwOnError: true }),
    show: (shown, set) =>
      set(queries.celebrations, (all) => all.map((one) => (one.id === item.id ? { ...one, shown } : one))),
  });
  const remove = useChange({
    parts: calendarParts,
    send: () => removeCelebration({ path, throwOnError: true }),
    done: () => t('Calendar_Removed', name),
    undo: () => () =>
      addCelebration({
        path: { guildId: server.id },
        body: { name, about: item.about, month: item.month, day: item.day, year: item.year },
        throwOnError: true,
      }),
  });
  const actions: Action[] = [];
  if (item.canChange) actions.push({ icon: 'pencil', label: t('Calendar_Change'), onPress: onEdit });
  if (item.canChange)
    actions.push({ icon: 'bin', label: t('Calendar_Remove'), onPress: () => remove.mutate(), danger: true });
  return (
    <View style={{ padding: 14, gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Txt size="small" bold style={{ width: 58 }}>
          {item.year ? format.date(noon(item.date)) : format.dayShortMonth(noon(item.date))}
        </Txt>
        <View style={{ flex: 1, gap: 4, opacity: item.shown ? 1 : 0.6 }}>
          <Txt bold>{name}</Txt>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Badge tone={tone}>{t(label)}</Badge>
            {!item.shown && <Badge>{t('Calendar_Off')}</Badge>}
          </View>
          {about ? (
            <Txt size="small" tone="muted">
              {about}
            </Txt>
          ) : null}
          {item.addedBy && (
            <Txt size="caption" tone="subtle">
              {t('Calendar_AddedBy', person(item.addedBy).name)}
            </Txt>
          )}
        </View>
        {actions.length > 0 && <Menu label={t('Calendar_Actions', name)} actions={actions} />}
      </View>
      {server.administrator && (
        <Toggle label={t('Calendar_ShowIt', name)} value={item.shown} onChange={(on) => turn.mutate(on)} />
      )}
    </View>
  );
}

function EditCelebration({ celebration, close }: { celebration?: CelebrationCard; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const [name, setName] = useState(celebration?.name ?? '');
  const [about, setAbout] = useState(celebration?.about ?? '');
  const [date, setDate] = useState(celebration ? pickedDate(celebration) : format.dateOf(new Date()));
  const [yearly, setYearly] = useState(!celebration?.year);
  const save = useChange({
    parts: calendarParts,
    send: () => {
      const [year = 0, month = 0, day = 0] = date.split('-').map(Number);
      const body = { name, about: about || null, month, day, year: yearly ? null : year };
      return celebration
        ? saveCelebration({ path: { guildId: server.id, id: celebration.id }, body, throwOnError: true })
        : addCelebration({ path: { guildId: server.id }, body, throwOnError: true });
    },
    done: () => t('Calendar_Saved'),
    after: close,
  });
  return (
    <Sheet open close={close} title={t(celebration ? 'Calendar_ChangeCelebration' : 'Calendar_AddCelebration')}>
      <Input label={t('Calendar_Name')} value={name} onChangeText={setName} maxLength={60} />
      <DateField label={t('Calendar_Date')} value={date} onChange={setDate} />
      <Toggle label={t('Calendar_EveryYear')} value={yearly} onChange={setYearly} />
      <Input label={t('Calendar_About')} value={about} onChangeText={setAbout} maxLength={300} multiline />
      <Button kind="primary" busy={save.isPending} disabled={!name.trim()} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
    </Sheet>
  );
}

function Vacations({ today, vacations }: { today: string; vacations: VacationCard[] }) {
  const t = useText();
  const [editing, setEditing] = useState<VacationCard | 'new'>();
  return (
    <>
      <Txt tone="muted">{t('Calendar_VacationsLead')}</Txt>
      <Button kind="primary" icon="plus" onPress={() => setEditing('new')}>
        {t('Calendar_AddVacation')}
      </Button>
      {vacations.length === 0 ? (
        <Empty title={t('Calendar_NoVacations')} />
      ) : (
        <Rows>
          {vacations.map((vacation) => (
            <VacationRow
              key={vacation.id}
              vacation={vacation}
              now={vacation.from <= today}
              onEdit={() => setEditing(vacation)}
            />
          ))}
        </Rows>
      )}
      {editing && (
        <EditVacation vacation={editing === 'new' ? undefined : editing} close={() => setEditing(undefined)} />
      )}
    </>
  );
}

function VacationRow({ vacation, now, onEdit }: { vacation: VacationCard; now: boolean; onEdit: () => void }) {
  const t = useText();
  const { server, session, person, format } = useServer();
  const mine = vacation.userId === session.userId;
  const remove = useChange({
    parts: calendarParts,
    send: () => removeVacation({ path: { guildId: server.id, id: vacation.id }, throwOnError: true }),
    done: () => t('Calendar_VacationRemoved'),
    // Nobody can add a vacation for someone else.
    undo: () =>
      mine
        ? () =>
            addVacation({
              path: { guildId: server.id },
              body: { from: vacation.from, to: vacation.to, note: vacation.note },
              throwOnError: true,
            })
        : undefined,
  });
  const actions: Action[] = [
    { icon: 'bin', label: t('Calendar_Remove'), onPress: () => remove.mutate(), danger: true },
  ];
  if (mine) actions.unshift({ icon: 'pencil', label: t('Calendar_Change'), onPress: onEdit });
  return (
    <View style={{ padding: 14, gap: 6 }}>
      <PersonRow
        id={vacation.userId}
        note={[format.range(vacation.from, vacation.to), vacation.note].filter(Boolean).join(' · ')}
      >
        {(mine || server.administrator) && (
          <Menu label={t('Calendar_Actions', person(vacation.userId).name)} actions={actions} />
        )}
      </PersonRow>
      {now && <Badge tone="good">{t('Calendar_OnVacation')}</Badge>}
    </View>
  );
}

function EditVacation({ vacation, close }: { vacation?: VacationCard; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const [from, setFrom] = useState(vacation?.from ?? format.dateOf(new Date()));
  const [to, setTo] = useState(vacation?.to ?? '');
  const [note, setNote] = useState(vacation?.note ?? '');
  const save = useChange({
    parts: calendarParts,
    send: () => {
      const body = { from, to, note: note || null };
      return vacation
        ? saveVacation({ path: { guildId: server.id, id: vacation.id }, body, throwOnError: true })
        : addVacation({ path: { guildId: server.id }, body, throwOnError: true });
    },
    done: () => t('Calendar_Saved'),
    after: close,
  });
  return (
    <Sheet open close={close} title={t(vacation ? 'Calendar_ChangeVacation' : 'Calendar_AddVacation')}>
      <DateField label={t('Calendar_FirstDay')} value={from} onChange={setFrom} />
      <DateField label={t('Calendar_LastDay')} value={to} least={from} onChange={setTo} />
      <Input
        label={t('Calendar_Note')}
        hint={t('Calendar_NoteHint')}
        value={note}
        onChangeText={setNote}
        maxLength={100}
      />
      <Button kind="primary" busy={save.isPending} disabled={!to || to < from} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
    </Sheet>
  );
}
