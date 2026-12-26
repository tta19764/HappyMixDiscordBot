import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import type { MapLayout, PhasmoMap } from '@/api/generated';
import type { IconName } from '@/components/icons';
import type { GameTab } from '@/features/games';
import { mapSizes } from '@/features/names';
import { stairSigns, type Way } from '@/features/plan';
import { factsOf, isFirst, places, type RoomKind, roomKinds, sizeLook, tabLook } from '@/features/rooms';
import { clear } from '../color';
import { useServer, useText } from '../server';
import { named, useColors } from '../theme';
import { Badge, Icon, Txt } from '../ui';

/** The signs of the Phasmophobia screens: a color always comes with an icon and, near it, a name. */

const row = { flexDirection: 'row', alignItems: 'center' } as const;

/** The color of a kind of room. */
export function useKindColor() {
  const colors = useColors();
  return (kind: RoomKind) => named(colors, roomKinds[kind].color) ?? colors.muted;
}

/** An icon on a tile of its color; a solid one is a thing on the plan. */
export function Sign({
  icon,
  color,
  solid,
  size = 28,
}: {
  icon: IconName;
  color: string;
  solid?: boolean;
  size?: number;
}) {
  const colors = useColors();
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 6,
        backgroundColor: solid ? color : clear(color, 0.18),
      }}
    >
      <Icon name={icon} size={Math.round(size * 0.66)} color={solid ? colors.bg : color} />
    </View>
  );
}

export function KindSign({ kind, size }: { kind: RoomKind; size?: number }) {
  return <Sign icon={roomKinds[kind].icon} color={useKindColor()(kind)} size={size} />;
}

/** What the colors of the rooms mean. */
export function Legend({ kinds, stairs }: { kinds: RoomKind[]; stairs?: Way }) {
  const t = useText();
  const colors = useColors();
  return (
    <View accessibilityLabel={t('Ph_Legend')} style={{ ...row, flexWrap: 'wrap', columnGap: 14, rowGap: 8 }}>
      {kinds.map((kind) => (
        <View key={kind} style={{ ...row, gap: 7 }}>
          <KindSign kind={kind} size={24} />
          <Txt size="small" tone="muted">
            {t(roomKinds[kind].label)}
          </Txt>
        </View>
      ))}
      {stairs && (
        <View style={{ ...row, gap: 7 }}>
          <Sign solid icon={stairSigns[stairs].icon} color={colors.text} size={24} />
          <Txt size="small" tone="muted">
            {t(stairSigns[stairs].label)}
          </Txt>
        </View>
      )}
    </View>
  );
}

/** One, two or three bars in the color of the size. */
export function SizeBars({ size }: { size: string }) {
  const colors = useColors();
  const { bars, color } = sizeLook(size);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 14 }}>
      {[1, 2, 3].map((bar) => (
        <View
          key={bar}
          style={{
            width: 4,
            height: (14 * bar) / 3,
            borderRadius: 1,
            backgroundColor: named(colors, color),
            opacity: bar > bars ? 0.25 : 1,
          }}
        />
      ))}
    </View>
  );
}

const Tag = ({ sign, children }: { sign: ReactNode; children: string }) => (
  <View style={{ ...row, gap: 6 }}>
    {sign}
    <Txt size="small" tone="muted">
      {children}
    </Txt>
  </View>
);

/** The kind of place, the size, and whether it is a good one to begin with. */
export function MapTags({ map, layout }: { map: PhasmoMap; layout: MapLayout }) {
  const t = useText();
  const colors = useColors();
  const place = places[map.id];
  return (
    <View style={{ ...row, flexWrap: 'wrap', columnGap: 14, rowGap: 6 }}>
      {place && <Tag sign={<Icon name={place.icon} size={18} color={colors.muted} />}>{t(place.label)}</Tag>}
      <Tag sign={<SizeBars size={layout.size} />}>{t(mapSizes[layout.size] ?? 'Ph_Size')}</Tag>
      {isFirst(map) && <Badge tone="good">{t('Ph_FirstMap')}</Badge>}
    </View>
  );
}

/** Rooms, floors and hiding spots as icons with numbers. */
export function MapFacts({ layout }: { layout: MapLayout }) {
  const t = useText();
  const { format } = useServer();
  const colors = useColors();
  return (
    <View style={{ ...row, flexWrap: 'wrap', columnGap: 14, rowGap: 6 }}>
      {factsOf(layout).map(({ icon, label, value }) => (
        <View key={label} accessible accessibilityLabel={`${t(label)}: ${value}`} style={{ ...row, gap: 5 }}>
          <Icon name={icon} size={18} color={colors.subtle} />
          <Txt bold>{format.number(value)}</Txt>
          <Txt size="caption" tone="subtle">
            {t(label)}
          </Txt>
        </View>
      ))}
    </View>
  );
}

/** The three parts of Phasmophobia side by side; under them, what the open one is for. */
export function PhasmoTabs({
  tabs,
  open,
  onChange,
}: {
  tabs: GameTab[];
  open: string | undefined;
  onChange: (key: string | undefined) => void;
}) {
  const t = useText();
  const colors = useColors();
  return (
    <View style={{ gap: 8 }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 8 }}>
        {tabs.map(({ key, label, icon }) => {
          const { color, hint } = tabLook(key);
          const on = open === key;
          return (
            <Pressable
              key={label}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t(label)}
              accessibilityHint={t(hint)}
              onPress={() => onChange(key)}
              style={{
                flex: 1,
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 6,
                paddingVertical: 10,
                borderRadius: 12,
                borderWidth: on ? 2 : 1,
                margin: on ? 0 : 1,
                borderColor: on ? colors.brand : colors.border,
                backgroundColor: colors.surface,
              }}
            >
              <Sign icon={icon} color={named(colors, color) ?? colors.muted} size={36} />
              <Txt size="small" bold tone={on ? 'text' : 'muted'} style={{ textAlign: 'center' }}>
                {t(label)}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      <Txt size="small" tone="muted">
        {t(tabLook(open).hint)}
      </Txt>
    </View>
  );
}
