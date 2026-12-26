import { type ComponentRef, type ReactNode, use, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { MapLayout, PhasmoMap } from '@/api/generated';
import type { IconName } from '@/components/icons';
import { cursedItems } from '@/features/names';
import {
  allMarks,
  contentsOf,
  counted,
  floorName,
  floorsOf,
  hasStairs,
  layoutNames,
  type MarkKind,
  mainFloor,
  markKinds,
  roomsOf,
  totals,
  traitsOf,
  wayOf,
} from '@/features/plan';
import { kindOf, kindsIn, roomKinds } from '@/features/rooms';
import type { TextKey } from '@/lib/textKey';
import { Select } from '../pickers';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Icon, ScrollTo, Section, Txt } from '../ui';
import { PlanView, useMarkColor } from './PlanView';
import { Dots, SourceLink } from './parts';
import { KindSign, Legend, MapTags, Sign } from './Signs';

/** Everything known about one map: its plan to look around, and where things are. */
export function MapPage({ map }: { map: PhasmoMap }) {
  const t = useText();
  const [part, setPart] = useState('full');
  const layout = map.layouts.find(({ id }) => id === part) ?? map.layouts[0];
  if (!layout) return null;
  return (
    <>
      <View style={{ gap: 6 }}>
        <Txt size="heading">{map.name}</Txt>
        <MapTags map={map} layout={layout} />
      </View>
      {map.layouts.length > 1 && (
        <View style={{ flexDirection: 'row' }}>
          <Select
            label={t('Ph_Layout')}
            value={layout.id}
            onChange={setPart}
            options={map.layouts.map(({ id }) => ({ value: id, label: t(layoutNames[id] ?? 'Ph_Layout') }))}
          />
        </View>
      )}
      <Chosen key={layout.id} map={map} layout={layout} />
    </>
  );
}

function Chosen({ map, layout }: { map: PhasmoMap; layout: MapLayout }) {
  const t = useText();
  const { format } = useServer();
  const colors = useColors();
  const scrollTo = use(ScrollTo);
  const top = useRef<ComponentRef<typeof View>>(null);
  const floors = floorsOf(map, layout);
  const [level, setLevel] = useState(() => {
    const main = mainFloor(map, layout);
    return Math.max(0, main ? floors.indexOf(main) : 0);
  });
  const [room, setRoom] = useState<string>();
  const [shown, setShown] = useState<MarkKind[]>(allMarks);
  const [shade, setShade] = useState(false);
  const color = useMarkColor();
  const floor = floors[level] ?? floors[0];
  if (!floor) return null;
  const count = totals(layout);
  /** From a list under the plan: its floor opens and the screen goes back up to the plan. */
  const show = (wanted: string) => {
    if (!roomsOf(floor, layout).includes(wanted))
      setLevel(
        Math.max(
          0,
          floors.findIndex((plan) => roomsOf(plan, layout).includes(wanted)),
        ),
      );
    setRoom(wanted);
    if (top.current) scrollTo(top.current);
  };
  const facts: [TextKey, number, IconName][] = [
    ['Ph_Rooms', layout.roomCount, 'rooms'],
    ['Ph_Floors', layout.floors, 'floors'],
    ['Ph_Exits', layout.exits.length, 'door'],
    ['Ph_Cameras', layout.cameras, 'monitor'],
    ['Ph_Lights', layout.lightLimit ?? 0, 'sun'],
    ['Ph_Unlock', map.unlockLevel || 1, 'star'],
  ];
  const places = (rooms: string[]) =>
    counted(rooms).map(({ room: where, count: times }) => (
      <Row key={where} room={where} title={times > 1 ? `${where} ×${times}` : where} show={() => show(where)} />
    ));
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {facts.map(([label, value, icon]) => (
          <View
            key={label}
            style={{
              flexGrow: 1,
              flexBasis: '30%',
              padding: 10,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
            }}
          >
            <Txt size="caption" tone="subtle" style={{ flex: 1 }}>
              {t(label)}
            </Txt>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Icon name={icon} size={18} color={colors.subtle} />
              <Txt size="heading">{format.number(value)}</Txt>
            </View>
          </View>
        ))}
      </View>
      <View ref={top} collapsable={false}>
        <Section title={t('Ph_Plan')}>
          <PlanView
            key={level}
            floor={floor}
            layout={layout}
            way={wayOf(map, floor)}
            label={`${map.name}: ${t(...floorName(floor))}`}
            shown={shown}
            shade={shade}
            chosen={room}
            choose={setRoom}
          >
            {floors.length > 1 && (
              <View style={{ flexDirection: 'row' }}>
                <Select
                  label={t('Ph_Floors')}
                  value={String(level)}
                  options={floors.map((plan, index) => ({
                    value: String(index),
                    label: t(...floorName(plan)),
                    hint: roomsOf(plan, layout).slice(0, 3).join(', '),
                  }))}
                  onChange={(value) => {
                    setLevel(Number(value));
                    setRoom(undefined);
                  }}
                />
              </View>
            )}
          </PlanView>
          <Legend
            kinds={kindsIn(roomsOf(floor, layout))}
            stairs={hasStairs(floor, layout) ? wayOf(map, floor) : undefined}
          />
          <Txt size="caption" tone="subtle">
            {t('Ph_PlanHelp')}
          </Txt>
          <View style={{ flexDirection: 'row' }}>
            <Select
              label={t('Ph_ChooseRoom')}
              value={room ?? ''}
              options={roomsOf(floor, layout).map((value) => ({
                value,
                label: value,
                hint: t(roomKinds[kindOf(value)].label),
              }))}
              onChange={setRoom}
            />
          </View>
          {room && <RoomFacts map={map} layout={layout} room={room} />}
          <Txt size="small" tone="subtle" bold>
            {t('Ph_Show')}
          </Txt>
          <View style={{ gap: 6 }}>
            {allMarks.map((kind) => (
              <Mark
                key={kind}
                on={shown.includes(kind)}
                flip={() => setShown(allMarks.filter((item) => shown.includes(item) !== (item === kind)))}
                icon={<Sign solid icon={markKinds[kind].icon} size={24} color={color(kind)} />}
                label={t(markKinds[kind].label)}
                count={count[kind]}
              />
            ))}
            {layout.noGhost.length > 0 && (
              <Mark
                on={shade}
                flip={() => setShade(!shade)}
                icon={<Sign icon="ghost" size={24} color={colors.subtle} />}
                label={t('Ph_NeverGhost')}
                count={layout.noGhost.length}
              />
            )}
          </View>
        </Section>
      </View>
      <Section title={t('Ph_Cursed')}>
        <Txt size="small" tone="muted">
          {t('Ph_CursedHelp')}
        </Txt>
        <View>
          {layout.cursed.map(({ item, room: where, place }) => (
            <Row
              key={item}
              room={where}
              title={t(cursedItems[item] ?? 'Ph_Cursed')}
              detail={place}
              show={() => show(where)}
            />
          ))}
        </View>
      </Section>
      <Section title={t('Ph_FuseBox')}>
        <Txt size="small" tone="muted">
          {t('Ph_FuseBoxHelp')}
        </Txt>
        <View>
          {layout.fuseBoxes.map(({ room: where, place }) => (
            <Row key={`${where} ${place}`} room={where} title={where} detail={place} show={() => show(where)} />
          ))}
        </View>
      </Section>
      <Section title={t('Ph_Exits')}>
        <View>{places(layout.exits)}</View>
      </Section>
      <Section title={t('Ph_Hiding')}>
        <View>{places(layout.hiding)}</View>
      </Section>
      <Section title={t('Ph_ByDifficulty')}>
        <ByDifficulty layout={layout} />
      </Section>
      {map.tips.length > 0 && (
        <Section title={t('Ph_Tips')}>
          <Dots texts={map.tips} />
        </Section>
      )}
      <Txt size="small" tone="subtle">
        {t('Ph_MapSource')}
      </Txt>
      <SourceLink url={map.source} />
    </>
  );
}

function Mark({
  on,
  flip,
  icon,
  label,
  count,
}: {
  on: boolean;
  flip: () => void;
  icon: ReactNode;
  label: string;
  count: number;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      onPress={flip}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 44,
        paddingHorizontal: 12,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: on ? colors.borderStrong : colors.border,
        backgroundColor: on ? colors.surface2 : 'transparent',
      }}
    >
      <View style={{ opacity: on ? 1 : 0.4 }}>{icon}</View>
      <Txt size="small" tone={on ? 'text' : 'muted'} style={{ flex: 1 }}>
        {label}
      </Txt>
      <Txt size="small" tone="subtle">
        {count}
      </Txt>
    </Pressable>
  );
}

/** A thing with its place; pressing it shows the room on the plan. */
function Row({ room, title, detail, show }: { room: string; title: string; detail?: string | null; show: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={show}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 46,
        paddingVertical: 6,
        borderBottomWidth: 1,
        borderColor: colors.border,
      }}
    >
      <KindSign kind={kindOf(room)} />
      <View style={{ flex: 1 }}>
        <Txt>{title}</Txt>
        {detail ? (
          <Txt size="small" tone="muted">
            {detail}
          </Txt>
        ) : null}
      </View>
      <Icon name="map" size={18} color={colors.subtle} />
    </Pressable>
  );
}

function RoomFacts({ map, layout, room }: { map: PhasmoMap; layout: MapLayout; room: string }) {
  const t = useText();
  const colors = useColors();
  const color = useMarkColor();
  const { fuse, exit, hiding, cursed } = contentsOf(layout, room);
  const traits = traitsOf(map, layout, room);
  const things: { kind: MarkKind; title: string; detail?: string | null }[] = [];
  if (exit > 0) things.push({ kind: 'exit', title: t('Ph_Room_Exit') });
  for (const { place } of fuse) things.push({ kind: 'fuse', title: t('Ph_Room_Fuse'), detail: place });
  if (hiding > 0) things.push({ kind: 'hiding', title: t('Ph_Room_Hiding', hiding) });
  for (const { item, place } of cursed)
    things.push({ kind: 'cursed', title: t(cursedItems[item] ?? 'Ph_Cursed'), detail: place });
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ gap: 8, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: colors.text }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <KindSign kind={kindOf(room)} size={36} />
        <View style={{ flex: 1 }}>
          <Txt bold>{room}</Txt>
          <Txt size="caption" tone="muted">
            {t(roomKinds[kindOf(room)].label)}
          </Txt>
        </View>
      </View>
      {things.length === 0 && traits.length === 0 && (
        <Txt size="small" tone="muted">
          {t('Ph_Room_Nothing')}
        </Txt>
      )}
      {things.map(({ kind, title, detail }) => (
        <View key={`${title} ${detail}`} style={{ flexDirection: 'row', gap: 10 }}>
          <Sign solid icon={markKinds[kind].icon} size={24} color={color(kind)} />
          <View style={{ flex: 1 }}>
            <Txt size="small">{title}</Txt>
            {detail ? (
              <Txt size="small" tone="muted">
                {detail}
              </Txt>
            ) : null}
          </View>
        </View>
      ))}
      <Dots texts={traits.map((trait) => t(trait))} />
    </View>
  );
}

function ByDifficulty({ layout }: { layout: MapLayout }) {
  const t = useText();
  const colors = useColors();
  const levels: TextKey[][] = [
    ['Ph_Diff_amateur'],
    ['Ph_Diff_intermediate'],
    ['Ph_Diff_professional'],
    ['Ph_Diff_nightmare', 'Ph_Diff_insanity'],
  ];
  return (
    <View>
      {levels.map((names, index) => {
        const [two, three, four] = layout.hidingOpen[index] ?? [];
        const facts: [string, number | undefined][] = [
          [t('Ph_OpenFor', '1–2'), two],
          [t('Ph_OpenFor', '3'), three],
          [t('Ph_OpenFor', '4'), four],
          [t('Ph_Doors'), index === 0 ? 0 : layout.doorsOpen[index - 1]],
        ];
        return (
          <View
            key={names[0]}
            style={{ gap: 4, paddingVertical: 10, borderTopWidth: index ? 1 : 0, borderColor: colors.border }}
          >
            <Txt bold>{names.map((name) => t(name)).join(', ')}</Txt>
            {facts.map(([label, value]) => (
              <View key={label} style={{ flexDirection: 'row', gap: 12 }}>
                <Txt size="small" tone="muted" style={{ flex: 1 }}>
                  {label}
                </Txt>
                <Txt size="small" bold>
                  {value}
                </Txt>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}
