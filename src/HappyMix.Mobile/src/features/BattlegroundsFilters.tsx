import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import type { BattlegroundsCard } from '@/api/generated';
import {
  activeFilters,
  type CardChoice,
  type CardSort,
  cleared,
  faceOf,
  keywordHint,
  keywordName,
  keywords,
  keywordsIn,
  picked,
  rangeOf,
  rangeText,
  sorts,
  tiers,
  toggle,
  typeName,
  typesIn,
} from '@/features/battlegrounds';
import type { TextKey } from '@/lib/textKey';
import { Select } from '../pickers';
import { useText } from '../server';
import { useColors } from '../theme';
import { Button, Icon, Input, Segments, Sheet, Toggle, Txt } from '../ui';
import { Painting } from './BattlegroundsCard';

export interface FilterProps {
  choice: CardChoice;
  change: (next: CardChoice) => void;
}

/** One value that is on or off. */
function Chip({
  label,
  hint,
  selected,
  square,
  onPress,
  children,
}: {
  label: string;
  hint?: string;
  selected: boolean;
  square?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: square ? 2 : 8,
        minHeight: 44,
        paddingHorizontal: square ? 0 : 6,
        flex: square ? 1 : undefined,
        borderRadius: square ? 8 : 22,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? colors.text : colors.border,
        backgroundColor: selected ? colors.surface2 : colors.surface,
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      {children}
    </Pressable>
  );
}

export function TierFilter({ choice, change }: FilterProps) {
  const t = useText();
  const colors = useColors();
  const chosen = picked(choice, 'tier');
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {tiers.map((tier) => (
        <Chip
          key={tier}
          square
          label={t('Hs_TierN', tier)}
          selected={chosen.includes(String(tier))}
          onPress={() => change(toggle(choice, 'tier', String(tier)))}
        >
          <Txt bold>{tier}</Txt>
          <Icon name="star" size={14} color={colors.warn} />
        </Chip>
      ))}
    </View>
  );
}

/** Minion types, each with a minion of it. */
export function TypeFilter({
  choice,
  change,
  cards,
  lobby,
}: FilterProps & {
  cards: BattlegroundsCard[];
  /** Offers to keep the cards without a type as well. */
  lobby?: boolean;
}) {
  const t = useText();
  const chosen = picked(choice, 'type');
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -16 }}>
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16 }}>
          {typesIn(cards).map((type) => {
            const face = faceOf(type, cards);
            return (
              <Chip
                key={type}
                label={typeName(type, t)}
                selected={chosen.includes(type)}
                onPress={() => change(toggle(choice, 'type', type))}
              >
                {face && <Painting card={face} width={32} round />}
                <Txt size="small" bold style={{ paddingRight: 8 }}>
                  {typeName(type, t)}
                </Txt>
              </Chip>
            );
          })}
        </View>
      </ScrollView>
      {lobby && chosen.length > 0 && (
        <Toggle
          label={t('Hs_Lobby')}
          hint={t('Hs_LobbyHint')}
          value={Boolean(choice.lobby)}
          onChange={(on) => change({ ...choice, lobby: on || undefined })}
        />
      )}
    </>
  );
}

/** What is chosen; pressing one takes it away. */
export function ActiveFilters({ choice, change }: FilterProps) {
  const t = useText();
  const colors = useColors();
  const active = activeFilters(choice, t);
  if (active.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {active.map(({ key, label, next }) => (
        <Chip key={key} label={t('Hs_Remove', label)} selected={false} onPress={() => change(next)}>
          <Txt size="small" style={{ paddingLeft: 8 }}>
            {label}
          </Txt>
          <Icon name="close" size={16} color={colors.subtle} />
        </Chip>
      ))}
      <Chip label={t('Hs_Clear')} selected={false} onPress={() => change(cleared(choice))}>
        <Txt size="small" bold style={{ paddingHorizontal: 8 }}>
          {t('Hs_Clear')}
        </Txt>
      </Chip>
    </View>
  );
}

function Range({ name, value, onChange }: { name: TextKey; value?: string; onChange: (value?: string) => void }) {
  const t = useText();
  const { from, to } = rangeOf(value);
  const read = (text: string) => (/^\d{1,3}$/.test(text) ? Number(text) : undefined);
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ flex: 1 }}>
        <Input
          label={t('Hs_RangeFrom', t(name))}
          keyboardType="number-pad"
          maxLength={3}
          value={from?.toString() ?? ''}
          onChangeText={(text) => onChange(rangeText(read(text), to))}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Input
          label={t('Hs_RangeTo', t(name))}
          keyboardType="number-pad"
          maxLength={3}
          value={to?.toString() ?? ''}
          onChangeText={(text) => onChange(rangeText(from, read(text)))}
        />
      </View>
    </View>
  );
}

/** The filters that are asked for less often. */
export function MoreFilters({
  choice,
  change,
  cards,
  found,
  close,
}: FilterProps & { cards: BattlegroundsCard[]; found: number; close: () => void }) {
  const t = useText();
  const chosen = picked(choice, 'word');
  return (
    <Sheet open close={close} title={t('Hs_Filters')}>
      <Txt size="small" tone="muted">
        {t('Hs_FiltersHint')}
      </Txt>
      <Txt size="small" bold>
        {t('Hs_Keywords')}
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {keywordsIn(cards).map((word) => (
          <Chip
            key={word}
            label={keywordName(word, t)}
            hint={word in keywords ? t(keywordHint(word)) : undefined}
            selected={chosen.includes(word)}
            onPress={() => change(toggle(choice, 'word', word))}
          >
            <Txt size="small" style={{ paddingHorizontal: 8 }}>
              {keywordName(word, t)}
            </Txt>
          </Chip>
        ))}
      </View>
      <Range name="Hs_Attack" value={choice.atk} onChange={(atk) => change({ ...choice, atk })} />
      <Range name="Hs_Health" value={choice.hp} onChange={(hp) => change({ ...choice, hp })} />
      <Txt size="small" bold>
        {t('Hs_Duos')}
      </Txt>
      <Segments
        value={choice.duos ?? 'any'}
        onChange={(duos) => change({ ...choice, duos: duos === 'any' ? undefined : duos })}
        options={[
          { value: 'any' as const, label: t('Hs_Duos_any') },
          { value: 'only', label: t('Hs_DuosOnly') },
          { value: 'no', label: t('Hs_Duos_no') },
        ]}
      />
      <View style={{ flexDirection: 'row' }}>
        <Select
          label={t('Hs_Sort')}
          value={choice.sort ?? 'tier'}
          onChange={(sort) => change({ ...choice, sort: sort === 'tier' ? undefined : sort })}
          options={(Object.keys(sorts) as CardSort[]).map((sort) => ({ value: sort, label: t(sorts[sort]) }))}
        />
      </View>
      <Button kind="primary" onPress={close}>
        {t.count('Hs_Show', found)}
      </Button>
    </Sheet>
  );
}
