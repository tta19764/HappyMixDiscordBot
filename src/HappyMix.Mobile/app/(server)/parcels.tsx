import { useQuery } from '@tanstack/react-query';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  addParcel,
  checkParcels,
  type ParcelCard,
  type ParcelList,
  type ParcelMessages,
  type ParcelPhase,
  type ParcelStop,
  removeParcel,
  removeParcelKey,
  renameParcel,
  restoreParcel,
  saveMyPhone,
  saveParcelKey,
  saveParcelMessages,
  saveParcelPhone,
  testParcelMessage,
} from '@/api/generated';
import { byUrgency, nameOf, parcelParts, spaced, stepOf } from '@/parcels/rules';
import { useChange } from '../../src/changes';
import { noon } from '../../src/format';
import { useServer, useText } from '../../src/server';
import type { TextKey } from '../../src/text';
import { useColors } from '../../src/theme';
import {
  BackButton,
  Badge,
  Button,
  Card,
  Empty,
  Facts,
  Icon,
  Input,
  Loaded,
  Menu,
  Screen,
  Section,
  Segments,
  Sheet,
  Toggle,
  type Tone,
  Txt,
} from '../../src/ui';

const views = {
  way: 'Parcels_OnTheWay',
  history: 'Parcels_History',
  details: 'Parcels_Details',
  messages: 'Parcels_Messages',
} as const;
type Shown = keyof typeof views;

const tones: Record<ParcelPhase, Tone> = {
  notFound: 'plain',
  created: 'plain',
  moving: 'info',
  courier: 'info',
  ready: 'good',
  received: 'good',
  problem: 'warn',
};

/** One's own Nova Poshta parcels. */
export default function Parcels() {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.parcels);
  const [view, setView] = useState<Shown>('way');
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/more" />
      <Txt size="title">{t('Parcels_Title')}</Txt>
      <Txt size="small" tone="muted">
        {t('Parcels_Lead')}
      </Txt>
      <Segments
        value={view}
        onChange={setView}
        options={(Object.keys(views) as Shown[]).map((value) => ({ value, label: t(views[value]) }))}
      />
      <Loaded query={query}>
        {(list) =>
          view === 'details' ? (
            <Details list={list} />
          ) : view === 'messages' ? (
            <Messages messages={list.messages} />
          ) : (
            <List key={view} list={list} history={view === 'history'} findMine={() => setView('details')} />
          )
        }
      </Loaded>
    </Screen>
  );
}

function List({ list, history, findMine }: { list: ParcelList; history: boolean; findMine: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ParcelCard>();
  const check = useChange({
    parts: parcelParts,
    send: () => checkParcels({ path: { guildId: server.id }, throwOnError: true }),
    done: () => t('Parcels_Checked'),
  });
  const shown = list.parcels.filter((parcel) => (parcel.phase === 'received') === history).sort(byUrgency);
  return (
    <>
      {!history && (
        <Button kind="primary" icon="plus" onPress={() => setAdding(true)}>
          {t('Parcels_Add')}
        </Button>
      )}
      {shown.length === 0 ? (
        <>
          <Empty
            title={t(history ? 'Parcels_HistoryEmpty' : 'Parcels_Empty')}
            body={t(history ? 'Parcels_HistoryBody' : 'Parcels_EmptyBody')}
          />
          {!history && !list.key && (
            <Button icon="search" onPress={findMine}>
              {t('Parcels_FindMine')}
            </Button>
          )}
        </>
      ) : (
        shown.map((parcel) => (
          <Parcel key={parcel.id} parcel={parcel} savedPhone={list.phone} onEdit={() => setEditing(parcel)} />
        ))
      )}
      {!history && shown.length > 0 && (
        <>
          <Button icon="refresh" busy={check.isPending} onPress={() => check.mutate()}>
            {t('Parcels_Check')}
          </Button>
          <Txt size="small" tone="subtle">
            {t('Parcels_Every', format.span(list.everyMinutes))}
          </Txt>
        </>
      )}
      {adding && <AddParcel phone={list.phone} close={() => setAdding(false)} />}
      {editing && (
        <EditParcel key={editing.id} parcel={editing} phone={list.phone} close={() => setEditing(undefined)} />
      )}
    </>
  );
}

function Parcel({ parcel, savedPhone, onEdit }: { parcel: ParcelCard; savedPhone: string | null; onEdit: () => void }) {
  const t = useText();
  const colors = useColors();
  const { server, queries, format } = useServer();
  const path = { guildId: server.id, id: parcel.id };
  const name = spaced(nameOf(parcel));
  const remove = useChange({
    parts: parcelParts,
    send: () => removeParcel({ path, throwOnError: true }),
    show: (_, set) =>
      set(queries.parcels, (all) => ({ ...all, parcels: all.parcels.filter(({ id }) => id !== parcel.id) })),
    done: () => t('Parcels_Removed', name),
    undo: () => () => restoreParcel({ path, throwOnError: true }),
  });
  const received = parcel.phase === 'received';
  const known = parcel.phase !== 'notFound';
  return (
    <Card style={[{ gap: 12 }, parcel.phase === 'ready' && { borderColor: colors.mint }]}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt size="heading">{name}</Txt>
          <Txt size="small" tone="subtle" selectable>
            {spaced(parcel.number)}
          </Txt>
          {parcel.byKey && (
            <Txt size="caption" tone="subtle">
              {t('Parcels_ByKey')}
            </Txt>
          )}
        </View>
        <Menu
          label={t('Parcels_Actions', name)}
          actions={[
            { label: t('Parcels_Change'), icon: 'pencil', onPress: onEdit },
            { label: t('Parcels_Open'), icon: 'external', onPress: () => void openBrowserAsync(parcel.url) },
            { label: t('Parcels_Remove'), icon: 'bin', onPress: () => remove.mutate(), danger: true },
          ]}
        />
      </View>
      <Badge tone={tones[parcel.phase]}>{t(`Parcels_Phase_${parcel.phase}`)}</Badge>
      {stepOf[parcel.phase] >= 0 && <Steps step={stepOf[parcel.phase]} />}
      {parcel.statusText && <Txt tone="muted">{parcel.statusText}</Txt>}
      {known && (
        <Facts
          facts={[
            [t('Parcels_Point'), parcel.point ?? parcel.toCity],
            [
              t('Parcels_Expected'),
              !received && parcel.phase !== 'ready' && parcel.expectedAt && format.moment(parcel.expectedAt),
            ],
            [
              t('Parcels_PaidStorage'),
              parcel.phase === 'ready' && parcel.paidStorageFrom && format.dayMonth(noon(parcel.paidStorageFrom)),
            ],
            [t('Parcels_Goods'), parcel.goodsCost !== null && format.hryvnias(parcel.goodsCost)],
            [
              t('Parcels_Delivery'),
              parcel.deliveryCost !== null &&
                `${format.hryvnias(parcel.deliveryCost)}${parcel.receiverPays === false ? ` · ${t('Parcels_DeliveryBySender')}` : ''}`,
            ],
            [t('Parcels_Contents'), parcel.label !== null && parcel.contents],
            [t('Parcels_Weight'), parcel.weight !== null && t('Parcels_Kg', format.number(parcel.weight, 2))],
            [t('Parcels_Sent'), parcel.sentAt && format.dayMonth(parcel.sentAt)],
            [t('Parcels_ReceivedAt'), received && format.moment(parcel.receivedAt ?? parcel.changedAt)],
          ]}
        />
      )}
      {known && !received && !parcel.hasDetails && (
        <View style={{ gap: 10, padding: 12, borderRadius: 8, backgroundColor: colors.surface2 }}>
          <Txt size="small" tone="muted">
            {t(savedPhone || parcel.hasOwnPhone ? 'Parcels_WrongPhone' : 'Parcels_MissingDetails')}
          </Txt>
          <Button onPress={onEdit}>{t('Parcels_AddPhone')}</Button>
        </View>
      )}
      {known && <Road parcel={parcel} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {parcel.paid && <Badge tone="good">{t('Parcels_Paid')}</Badge>}
        <Txt size="caption" tone="subtle" style={{ flex: 1 }}>
          {parcel.checkedAt ? t('Parcels_CheckedAgo', format.ago(parcel.checkedAt)) : t('Parcels_NotChecked')}
        </Txt>
      </View>
    </Card>
  );
}

const steps = ['Parcels_Step_created', 'Parcels_Step_moving', 'Parcels_Step_ready', 'Parcels_Step_received'] as const;

function Steps({ step }: { step: number }) {
  const t = useText();
  const colors = useColors();
  return (
    <View accessible accessibilityLabel={t(steps[step] ?? steps[0])} style={{ flexDirection: 'row', gap: 6 }}>
      {steps.map((label, index) => (
        <View
          key={label}
          style={{
            flex: 1,
            height: 6,
            borderRadius: 3,
            backgroundColor: index <= step ? colors.mint : colors.surface2,
          }}
        />
      ))}
    </View>
  );
}

/** Every step of the way, newest first like in the Nova Poshta app; asked for only when it is opened. */
function Road({ parcel }: { parcel: ParcelCard }) {
  const t = useText();
  const colors = useColors();
  const { queries, format } = useServer();
  const [open, setOpen] = useState(false);
  const query = useQuery({ ...queries.parcelRoad(parcel.id), enabled: open });
  return (
    <View style={{ borderTopWidth: 1, borderColor: colors.border, gap: 12 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48 }}
      >
        <Txt size="small" bold style={{ flex: 1 }}>
          {t('Parcels_Road')}
        </Txt>
        <Icon name={open ? 'up' : 'chevron'} size={16} color={colors.subtle} />
      </Pressable>
      {open && (
        <Loaded query={query}>
          {(road) =>
            road.stops.length === 0 ? (
              <Txt size="small" tone="muted">
                {t('Parcels_RoadNone')}
              </Txt>
            ) : (
              <>
                {road.askedAt && Date.now() - Date.parse(road.askedAt) > 5 * 60_000 && (
                  <Txt size="small" tone="muted">
                    {t('Parcels_RoadOld', format.ago(road.askedAt))}
                  </Txt>
                )}
                <View>
                  {[...road.stops].reverse().map((stop, index, all) => (
                    <Stop
                      key={`${stop.at} ${stop.name}`}
                      stop={stop}
                      goal={index === 0}
                      last={index === all.length - 1}
                    />
                  ))}
                </View>
                <Facts
                  facts={[
                    [t('Parcels_Size'), road.size && t('Parcels_Cm', road.size)],
                    [
                      t('Parcels_VolumeWeight'),
                      road.volumeWeight !== null && t('Parcels_Kg', format.number(road.volumeWeight, 2)),
                    ],
                  ]}
                />
              </>
            )
          }
        </Loaded>
      )}
    </View>
  );
}

function Stop({ stop, goal, last }: { stop: ParcelStop; goal: boolean; last: boolean }) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const now = stop.when === 'now';
  const next = stop.when === 'next';
  const line = next ? colors.borderStrong : colors.mint;
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <View style={{ width: 24, alignItems: 'center' }}>
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: line,
            backgroundColor: now ? colors.mint : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {(!next || goal) && (
            <Icon
              name={now ? 'truck' : next ? 'flag' : 'check'}
              size={14}
              color={now ? colors.bg : next ? colors.subtle : colors.mint}
            />
          )}
        </View>
        {!last && <View style={{ flex: 1, width: 2, minHeight: 12, backgroundColor: line }} />}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : 14 }}>
        <Txt size="small" bold={now} tone={next && !goal ? 'muted' : 'text'}>
          {`${now || next ? `${t(now ? 'Parcels_RoadNow' : 'Parcels_RoadNext')}: ` : ''}${stop.name}`}
        </Txt>
        {stop.place && (
          <Txt size="small" tone="subtle">
            {stop.place}
          </Txt>
        )}
        {stop.at && (
          <Txt size="caption" tone="subtle">
            {stop.hasTime ? format.moment(stop.at) : format.dayMonth(stop.at)}
          </Txt>
        )}
      </View>
    </View>
  );
}

function AddParcel({ phone, close }: { phone: string | null; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [number, setNumber] = useState('');
  const [label, setLabel] = useState('');
  const [own, setOwn] = useState('');
  const add = useChange({
    parts: parcelParts,
    send: async () =>
      (
        await addParcel({
          path: { guildId: server.id },
          body: { number, label: label || null, phone: own || null },
          throwOnError: true,
        })
      ).data,
    done: (_, data) =>
      data.phase === 'notFound' ? t('Parcels_AddedUnknown') : t('Parcels_Added', spaced(nameOf(data))),
    after: close,
  });
  return (
    <Sheet open close={close} title={t('Parcels_Add')}>
      <Txt size="small" tone="muted">
        {t('Parcels_AddLead')}
      </Txt>
      <Input
        label={t('Parcels_Number')}
        value={number}
        onChangeText={setNumber}
        maxLength={60}
        autoCapitalize="characters"
        placeholder="20 4500 0000 0000"
      />
      <Input
        label={t('Parcels_Label')}
        value={label}
        onChangeText={setLabel}
        maxLength={60}
        placeholder={t('Parcels_LabelExample')}
      />
      <PhoneInput
        label={t('Parcels_ParcelPhone')}
        hint={phone ? t('Parcels_ParcelPhoneSaved', phone) : t('Parcels_ParcelPhoneWhy')}
        value={own}
        onChange={setOwn}
      />
      <Button kind="primary" icon="plus" busy={add.isPending} disabled={!number.trim()} onPress={() => add.mutate()}>
        {t('Parcels_Add')}
      </Button>
    </Sheet>
  );
}

const PhoneInput = ({
  onChange,
  ...input
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
}) => <Input {...input} onChangeText={onChange} keyboardType="phone-pad" maxLength={30} placeholder="050 123 45 67" />;

/** The name of a parcel and the phone on it. */
function EditParcel({ parcel, phone, close }: { parcel: ParcelCard; phone: string | null; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [label, setLabel] = useState(parcel.label ?? '');
  const [own, setOwn] = useState('');
  const path = { guildId: server.id, id: parcel.id };
  const save = useChange<{ forget: boolean }>({
    parts: parcelParts,
    send: async ({ forget }) => {
      if (label.trim() !== (parcel.label ?? ''))
        await renameParcel({ path, body: { label: label || null }, throwOnError: true });
      if (forget || own.trim())
        await saveParcelPhone({ path, body: { phone: forget ? null : own }, throwOnError: true });
    },
    done: () => t('Parcels_Changed'),
    after: close,
  });
  return (
    <Sheet open close={close} title={t('Parcels_Change')}>
      <Txt size="small" tone="muted">
        {spaced(parcel.number)}
      </Txt>
      <Input label={t('Parcels_Label')} value={label} onChangeText={setLabel} maxLength={60} />
      <PhoneInput
        label={t('Parcels_ParcelPhone')}
        hint={
          parcel.hasOwnPhone
            ? t('Parcels_OwnPhoneNow')
            : phone
              ? t('Parcels_ParcelPhoneSaved', phone)
              : t('Parcels_ParcelPhoneWhy')
        }
        value={own}
        onChange={setOwn}
      />
      <Button kind="primary" busy={save.isPending} onPress={() => save.mutate({ forget: false })}>
        {t('Plan_Save')}
      </Button>
      {parcel.hasOwnPhone && (
        <Button disabled={save.isPending} onPress={() => save.mutate({ forget: true })}>
          {t('Parcels_ForgetPhone')}
        </Button>
      )}
    </Sheet>
  );
}

function Details({ list }: { list: ParcelList }) {
  const t = useText();
  const { server, format } = useServer();
  const [phone, setPhone] = useState('');
  const [key, setKey] = useState('');
  const path = { guildId: server.id };
  const savePhone = useChange<string | null>({
    parts: parcelParts,
    send: (value) => saveMyPhone({ path, body: { phone: value }, throwOnError: true }),
    done: (value) => t(value ? 'Parcels_PhoneSaved' : 'Parcels_PhoneForgotten'),
    after: () => setPhone(''),
  });
  const connect = useChange({
    parts: parcelParts,
    send: async () => (await saveParcelKey({ path, body: { key }, throwOnError: true })).data,
    done: (_, data) => t.count('Parcels_KeyAdded', data.found),
    after: () => setKey(''),
  });
  const removeKey = useChange({
    parts: parcelParts,
    send: () => removeParcelKey({ path, throwOnError: true }),
    done: () => t('Parcels_KeyRemoved'),
  });
  const works = list.key && !list.key.rejected;
  const levels: [TextKey, TextKey, Tone, TextKey][] = [
    ['Parcels_Level1', 'Parcels_Level1Body', 'good', 'Parcels_Works'],
    ['Parcels_Level2', 'Parcels_Level2Body', list.phone ? 'good' : 'plain', list.phone ? 'Parcels_On' : 'Parcels_Off'],
    [
      'Parcels_Level3',
      'Parcels_Level3Body',
      works ? 'good' : list.key ? 'warn' : 'plain',
      works ? 'Parcels_On' : list.key ? 'Parcels_Stopped' : 'Parcels_Off',
    ],
  ];
  return (
    <>
      <Section title={t('Parcels_LevelsTitle')}>
        {levels.map(([title, body, tone, state]) => (
          <View key={title} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Txt bold style={{ flex: 1 }}>
                {t(title)}
              </Txt>
              <Badge tone={tone}>{t(state)}</Badge>
            </View>
            <Txt size="small" tone="muted">
              {t(body)}
            </Txt>
          </View>
        ))}
      </Section>
      <Section title={t('Parcels_PhoneTitle')}>
        <Txt size="small" tone="muted">
          {t('Parcels_PhoneLead')}
        </Txt>
        {list.phone && (
          <>
            <Txt bold>{t('Parcels_PhoneNow', list.phone)}</Txt>
            <Button disabled={savePhone.isPending} onPress={() => savePhone.mutate(null)}>
              {t('Parcels_ForgetPhone')}
            </Button>
          </>
        )}
        <PhoneInput label={t('Parcels_PhoneField')} hint={t('Parcels_PhoneSafe')} value={phone} onChange={setPhone} />
        <Button
          kind="primary"
          busy={savePhone.isPending}
          disabled={!phone.trim()}
          onPress={() => savePhone.mutate(phone)}
        >
          {t('Parcels_PhoneSave')}
        </Button>
      </Section>
      <Section title={t('Parcels_KeyTitle')}>
        <Txt size="small" tone="muted">
          {t('Parcels_KeyLead')}
        </Txt>
        {list.key && (
          <>
            <Txt tone={works ? 'text' : 'warn'}>
              {t(works ? 'Parcels_KeyWorks' : 'Parcels_KeyDead')}
              {works && list.key.checkedAt && ` ${t('Parcels_CheckedAgo', format.ago(list.key.checkedAt))}.`}
            </Txt>
            <Button icon="bin" busy={removeKey.isPending} onPress={() => removeKey.mutate()}>
              {t('Parcels_KeyRemove')}
            </Button>
          </>
        )}
        {(['Parcels_KeyStep1', 'Parcels_KeyStep2', 'Parcels_KeyStep3', 'Parcels_KeyStep4'] as const).map(
          (step, index) => (
            <Txt key={step} size="small">
              {`${index + 1}. ${t(step)}`}
            </Txt>
          ),
        )}
        <Button
          icon="external"
          onPress={() => void openBrowserAsync('https://new.novaposhta.ua/dashboard/settings/developers')}
        >
          {t('Parcels_KeyOpen')}
        </Button>
        <Input
          label={t('Parcels_KeyField')}
          value={key}
          onChangeText={setKey}
          maxLength={100}
          secureTextEntry
          autoCapitalize="none"
        />
        <Button kind="primary" busy={connect.isPending} disabled={!key.trim()} onPress={() => connect.mutate()}>
          {t('Parcels_KeySave')}
        </Button>
        <Txt size="small" bold>
          {t('Parcels_KeySafe')}
        </Txt>
        {(['Parcels_KeySafe1', 'Parcels_KeySafe2', 'Parcels_KeySafe3', 'Parcels_KeySafe4'] as const).map((line) => (
          <Txt key={line} size="small" tone="muted">
            {t(line)}
          </Txt>
        ))}
      </Section>
    </>
  );
}

type Choice = [keyof ParcelMessages, TextKey, TextKey?];
const places: Choice[] = [
  ['dm', 'Parcels_MsgDm', 'Parcels_MsgDmHint'],
  ['bell', 'Parcels_MsgBell'],
];
const news: Choice[] = [
  ['found', 'Parcels_MsgFound', 'Parcels_MsgFoundHint'],
  ['moving', 'Parcels_MsgMoving'],
  ['ready', 'Parcels_MsgReady', 'Parcels_MsgReadyHint'],
  ['received', 'Parcels_MsgReceived', 'Parcels_MsgReceivedHint'],
  ['problem', 'Parcels_MsgProblem', 'Parcels_MsgProblemHint'],
];

/** What the bot writes about, and where. */
function Messages({ messages }: { messages: ParcelMessages }) {
  const t = useText();
  const { server, queries } = useServer();
  const path = { guildId: server.id };
  const save = useChange<ParcelMessages>({
    parts: [['parcels']],
    send: (body) => saveParcelMessages({ path, body, throwOnError: true }),
    show: (next, set) => set(queries.parcels, (all) => ({ ...all, messages: next })),
  });
  const test = useChange({
    parts: [],
    send: () => testParcelMessage({ path, throwOnError: true }),
    done: () => t('Parcels_MsgTestSent'),
  });
  const none = !messages.dm && !messages.bell;
  const toggles = (choices: Choice[], disabled = false) =>
    choices.map(([key, label, hint]) => (
      <Toggle
        key={key}
        label={t(label)}
        hint={hint && t(hint)}
        value={messages[key]}
        disabled={disabled}
        onChange={(on) => save.mutate({ ...messages, [key]: on })}
      />
    ));
  return (
    <>
      <Section title={t('Parcels_MsgWhere')}>
        {toggles(places)}
        <Txt size="small" tone="muted">
          {t('Parcels_MsgTestHint')}
        </Txt>
        <Button icon="bell" busy={test.isPending} onPress={() => test.mutate()}>
          {t('Parcels_MsgTest')}
        </Button>
      </Section>
      <Section title={t('Parcels_MsgWhat')}>
        {none && <Txt tone="warn">{t('Parcels_MsgNone')}</Txt>}
        {toggles(news, none)}
      </Section>
    </>
  );
}
