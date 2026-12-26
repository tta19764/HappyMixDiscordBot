import { Image } from 'expo-image';
import { useState } from 'react';
import { type DimensionValue, Pressable, Text, View } from 'react-native';
import type { BattlegroundsCard } from '@/api/generated';
import {
  artOf,
  cardFrame,
  factsOf,
  goesWith,
  keywordHint,
  keywordName,
  keywords,
  kindName,
  originalOf,
  otherName,
  type Run,
  renderOf,
  runsOf,
  typeName,
  untranslated,
  wordsOf,
} from '@/features/battlegrounds';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Badge, Button, Card, Facts, Icon, Sheet, Txt, useSource } from '../ui';

/** The square painting of a card; an empty frame when it can't be shown. */
export function Painting({
  card,
  large,
  width,
  round,
}: {
  card: BattlegroundsCard;
  large?: boolean;
  width: DimensionValue;
  round?: boolean;
}) {
  const colors = useColors();
  const { server } = useServer();
  return (
    <View
      style={{
        width,
        aspectRatio: 1,
        borderRadius: round ? 999 : 8,
        overflow: 'hidden',
        backgroundColor: colors.surface2,
      }}
    >
      <Image
        source={useSource(artOf(server.id, card, large))}
        // Narrow paintings have white strips at the sides.
        style={{ width: '100%', height: '100%', transform: [{ scale: 1.42 }] }}
        contentFit="cover"
        transition={180}
        recyclingKey={card.id}
        accessible={false}
      />
    </View>
  );
}

/** The card as in the game; its painting when there is no such picture. */
export function CardPicture({
  card,
  large,
  width = '100%',
}: {
  card: BattlegroundsCard;
  large?: boolean;
  width?: DimensionValue;
}) {
  const t = useText();
  const { server } = useServer();
  const [failed, setFailed] = useState(false);
  const source = useSource(failed ? undefined : renderOf(server.id, card, t.language, large));
  const { left, top, width: wide, height, of } = cardFrame;
  const percent = (part: number, whole: number): DimensionValue => `${(part / whole) * 100}%`;
  if (!source) return <Painting card={card} large={large} width={width} />;
  return (
    <View style={{ width, aspectRatio: wide / height, overflow: 'hidden' }}>
      <Image
        source={source}
        style={{
          position: 'absolute',
          width: percent(of[0], wide),
          height: percent(of[1], height),
          left: percent(-left, wide),
          top: percent(-top, height),
        }}
        contentFit="contain"
        transition={180}
        recyclingKey={card.id}
        accessible={false}
        onError={() => setFailed(true)}
      />
    </View>
  );
}

/** A card's text with its own bold words; those that changed are marked as well. */
export function Words({ runs, mark }: { runs: Run[]; mark?: 'before' | 'after' }) {
  const colors = useColors();
  return runs.map((run, index) => (
    <Text
      // biome-ignore lint/suspicious/noArrayIndexKey: the pieces of a text have no other name.
      key={index}
      style={[
        run.bold && { fontWeight: '600' },
        run.italic && { fontStyle: 'italic' },
        run.changed &&
          (mark === 'before'
            ? { color: colors.danger, backgroundColor: colors.dangerTint, textDecorationLine: 'line-through' }
            : { color: colors.mint, backgroundColor: colors.mintTint, fontWeight: '600' }),
      ]}
    >
      {run.text}
    </Text>
  ));
}

/** On a card nobody has put into Ukrainian yet. */
export function Untranslated() {
  const t = useText();
  return <Badge tone="warn">{t('Hs_Untranslated')}</Badge>;
}

/** Next to our Ukrainian name, the one the game has. */
export function OfficialName({ card }: { card: BattlegroundsCard }) {
  const t = useText();
  const original = originalOf(card, t.language);
  return original ? (
    <Txt size="small" tone="subtle">
      {original.name}
    </Txt>
  ) : null;
}

/** The numbers of a card the way players say them: tier, attack/health, armor, price. */
function Stats({ card }: { card: BattlegroundsCard }) {
  const t = useText();
  const colors = useColors();
  const numbers = [
    { value: card.tier, icon: 'star', color: colors.warn },
    { value: card.armor, icon: 'shield', color: colors.subtle },
    { value: card.cost, icon: 'coin', color: colors.warn },
  ] as const;
  return (
    <View
      accessible
      accessibilityLabel={factsOf(card, t)
        .map(([label, value]) => `${label}: ${value}`)
        .join(', ')}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
    >
      {card.attack !== null && (
        <Txt size="small" bold>
          {card.attack}/{card.health}
        </Txt>
      )}
      {numbers.map(
        ({ value, icon, color }) =>
          value !== null && (
            <View key={icon} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              <Icon name={icon} size={14} color={color} />
              <Txt size="small" bold>
                {value}
              </Txt>
            </View>
          ),
      )}
    </View>
  );
}

/**
 * A card as a picture that opens it. Heroes have only their painting, so their power is written under it. The pictures
 * are never Ukrainian, so there every card has its words under it.
 */
export function CardTile({ card, onOpen, small }: { card: BattlegroundsCard; onOpen: () => void; small?: boolean }) {
  const t = useText();
  const colors = useColors();
  const words = wordsOf(card, t.language);
  const hero = card.kind === 'hero';
  const said = hero || t.language === 'uk';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={words.name}
      onPress={onOpen}
      style={({ pressed }) => [
        { width: small ? '31%' : '48%', gap: 8, transform: [{ scale: pressed ? 0.96 : 1 }] },
        hero && {
          padding: 10,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <CardPicture card={card} />
      {said && (
        <Txt size="small" bold>
          {words.name}
        </Txt>
      )}
      {said && !small && (
        <>
          {hero && <Stats card={card} />}
          {untranslated(card, t.language) && <Untranslated />}
          <Txt size="small" tone="muted">
            <Words runs={runsOf(words.text)} />
          </Txt>
        </>
      )}
    </Pressable>
  );
}

/** Cards two in a row, or three when they are only an addition. */
export const Tiles = ({
  cards,
  small,
  onOpen,
}: {
  cards: BattlegroundsCard[];
  small?: boolean;
  onOpen: (card: BattlegroundsCard) => void;
}) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: small ? '3%' : '4%', rowGap: 12 }}>
    {cards.map((card) => (
      <CardTile key={card.id} card={card} small={small} onOpen={() => onOpen(card)} />
    ))}
  </View>
);

/** A card as a line: quick to read through many of them. */
export function CardRow({ card, onOpen }: { card: BattlegroundsCard; onOpen: () => void }) {
  const t = useText();
  const words = wordsOf(card, t.language);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={words.name}
      onPress={onOpen}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <Card style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 12 }}>
        <Painting card={card} width={56} />
        <View style={{ flex: 1, gap: 3 }}>
          <Txt bold>{words.name}</Txt>
          <OfficialName card={card} />
          <Stats card={card} />
          {untranslated(card, t.language) && <Untranslated />}
          <Txt size="caption" tone="subtle">
            {[
              kindName(card, t),
              ...card.types.map((type) => typeName(type, t)),
              ...(card.duos ? [t('Hs_Duos')] : []),
            ].join(' · ')}
          </Txt>
          {words.text !== '' && (
            <Txt size="small" tone="muted">
              <Words runs={runsOf(words.text)} />
            </Txt>
          )}
        </View>
      </Card>
    </Pressable>
  );
}

/** All about one card, and what it goes well with. */
export function CardSheet({
  card,
  cards,
  onOpen,
  close,
}: {
  card: BattlegroundsCard;
  cards: BattlegroundsCard[];
  onOpen: (card: BattlegroundsCard) => void;
  close: () => void;
}) {
  const t = useText();
  const words = wordsOf(card, t.language);
  const original = originalOf(card, t.language);
  const [asPrinted, setAsPrinted] = useState<string>();
  const other = otherName(card, t.language);
  const known = [...card.keywords, ...card.mentions].filter((id) => id in keywords);
  const friends = goesWith(card, cards, 6);
  return (
    <Sheet open close={close} title={words.name}>
      <Txt size="small" tone="muted">
        {[kindName(card, t), ...(other === words.name ? [] : [other])].join(' · ')}
      </Txt>
      <View style={{ alignItems: 'center' }}>
        <CardPicture key={card.id} card={card} large width="70%" />
      </View>
      {words.power && (
        <Txt>
          <Txt tone="subtle">{t('Hs_Power')}: </Txt>
          <Txt bold>{words.power}</Txt>
        </Txt>
      )}
      {words.text !== '' && (
        <Txt selectable>
          <Words runs={runsOf(words.text)} />
        </Txt>
      )}
      {original &&
        (original.text !== '' || original.power) &&
        (asPrinted === card.id ? (
          <Card style={{ padding: 12, gap: 4 }}>
            {original.power && (
              <Txt size="small" bold>
                {original.power}
              </Txt>
            )}
            <Txt size="small" selectable>
              <Words runs={runsOf(original.text)} />
            </Txt>
          </Card>
        ) : (
          <Button onPress={() => setAsPrinted(card.id)}>{t('Hs_Original')}</Button>
        ))}
      {untranslated(card, t.language) && <Untranslated />}
      {card.duos && <Badge tone="info">{t('Hs_DuosOnly')}</Badge>}
      <Facts facts={factsOf(card, t).map(([label, value]) => [label, String(value)])} />
      {known.map((id) => (
        <Txt key={id} size="small" tone="muted">
          <Txt size="small" bold>
            {keywordName(id, t)}:{' '}
          </Txt>
          {t(keywordHint(id))}
        </Txt>
      ))}
      {friends.length > 0 && (
        <View style={{ gap: 8 }}>
          <Txt bold>{t('Hs_GoesWith')}</Txt>
          <Txt size="small" tone="subtle">
            {t('Hs_GoesWithHint')}
          </Txt>
          <Tiles small cards={friends} onOpen={onOpen} />
        </View>
      )}
      <Button onPress={close}>{t('Close')}</Button>
    </Sheet>
  );
}
