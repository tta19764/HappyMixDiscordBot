import { Image } from 'expo-image';
import { memo, type ReactNode, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { WikiText } from '@/api/generated';
import { type EntryKind, type Key, keyOf, type Wiki as WikiPages } from '@/features/barotrauma/wiki';
import {
  pathOf,
  pictureOf,
  sheets,
  type WikiCell,
  type WikiIcon,
  type WikiPicture,
} from '@/features/barotrauma/wikiIcons';
import type { TextKey } from '@/lib/textKey';
import { useText } from '../../server';
import { named, useColors } from '../../theme';
import { Button, Txt } from '../../ui';

export type Show = (key: Key) => void;

export const useWords = () => {
  const t = useText();
  return {
    t,
    say: (text: WikiText) => text[t.language],
    /** The game's words come from the server as parts of a key. */
    word: (key: string) => t(`Baro_W${key}` as TextKey),
  };
};

const files = {
  item: require('../../../../HappyMix.Web/src/features/barotrauma/items.webp'),
  creature: require('../../../../HappyMix.Web/src/features/barotrauma/creatures.webp'),
  submarine: require('../../../../HappyMix.Web/src/features/barotrauma/submarines.webp'),
};
/** Many creatures are dark, so they swim in lighter water, in both looks. */
export const water = '#4b7888';
export const isWide = ({ cell }: WikiPicture) => cell !== undefined && cell.sheet !== 'item';

/** Only decoration: the name is always next to it. */
export const Drawing = memo(function Drawing({ icon, color, size }: { icon: WikiIcon; color: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Path d={pathOf(icon)} fill={color} />
    </Svg>
  );
});

/** Something as it is in the game: a window onto the sheet with all of its kind. */
export const Shown = memo(function Shown({ cell: { sheet, column, row }, width }: { cell: WikiCell; width: number }) {
  const { columns, rows, ratio } = sheets[sheet];
  const height = width / ratio;
  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      <Image
        source={files[sheet]}
        // Every size shares the same picture in memory.
        allowDownscaling={false}
        style={{
          position: 'absolute',
          left: -column * width,
          top: -row * height,
          width: columns * width,
          height: rows * height,
        }}
      />
    </View>
  );
});

/** A picture on a pale field of its own color. */
export function Framed({ of: { icon, tone, cell }, size, large }: { of: WikiPicture; size: number; large?: boolean }) {
  const colors = useColors();
  const color = named(colors, tone) ?? colors.text;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: large ? undefined : size * 1.45,
        height: size * 1.45,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: large ? 10 : 8,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          backgroundColor: color,
          opacity: cell ? 0.25 : 0.1,
        }}
      />
      {large && (
        <View
          style={{ position: 'absolute', right: -40, bottom: -80, opacity: 0.1, transform: [{ rotate: '-12deg' }] }}
        >
          <Drawing icon={icon} color={color} size={size * 2.6} />
        </View>
      )}
      {cell ? <Shown cell={cell} width={size * 1.25} /> : <Drawing icon={icon} color={color} size={size} />}
    </View>
  );
}

/** Names that lead to their own pages. */
export function Links({ kind, ids, wiki, show }: { kind: EntryKind; ids: string[]; wiki: WikiPages; show: Show }) {
  const { t, say } = useWords();
  const colors = useColors();
  const [all, setAll] = useState(false);
  const shown = all ? ids : ids.slice(0, 10);
  return (
    <View style={{ flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {shown.map((id) => {
        const name = kind === 'submarine' ? undefined : wiki[kind](id)?.name;
        const picture = pictureOf(wiki, kind, id);
        const { icon, tone, cell } = picture;
        return (
          name && (
            <Button
              key={id}
              icon={
                cell ? (
                  <View style={isWide(picture) && { borderRadius: 6, overflow: 'hidden', backgroundColor: water }}>
                    <Shown cell={cell} width={isWide(picture) ? 52 : 26} />
                  </View>
                ) : (
                  <Drawing icon={icon} color={named(colors, tone) ?? colors.text} size={20} />
                )
              }
              style={{ maxWidth: '100%' }}
              onPress={() => show(keyOf(kind, id))}
            >
              {say(name)}
            </Button>
          )
        );
      })}
      {shown.length < ids.length && (
        <Button kind="quiet" onPress={() => setAll(true)}>
          {t('Baro_WMore', ids.length - shown.length)}
        </Button>
      )}
    </View>
  );
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Txt size="small" bold>
        {label}
      </Txt>
      {children}
    </View>
  );
}

/** What to do, in order. */
export function Steps({ of }: { of: WikiText[] }) {
  const { say } = useWords();
  return (
    <View style={{ gap: 10 }}>
      {of.map((step, index) => (
        <View key={step.en} style={{ flexDirection: 'row', gap: 10 }}>
          <Txt bold tone="subtle" style={{ minWidth: 20 }}>
            {`${index + 1}.`}
          </Txt>
          <Txt style={{ flex: 1 }}>{say(step)}</Txt>
        </View>
      ))}
    </View>
  );
}
