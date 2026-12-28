import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { allPoints, levels, say, type Way, waysOf, withPoints } from '@/features/dota-event/event';
import { adviceFor, givenBy } from '@/features/dota-event/upgrades';
import { useText } from '../../server';
import { useColors } from '../../theme';
import { Card, Icon, IconButton, Txt } from '../../ui';
import { type HeroProps, Points } from './parts';

/** How many points one has, and right under it what to take for them. */
export function Bonuses({ hero, run, onChange }: HeroProps) {
  const t = useText();
  const colors = useColors();
  const { layout, left, next, guessed } = adviceFor(hero[run.level], run.points);
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <Txt bold>{t('De_Bonuses')}</Txt>
        <Txt size="small" tone="muted">
          {t('De_BonusesLead', hero.name, say(levels[run.level], t.language))}
        </Txt>
      </View>
      <Amount value={run.points} onChange={(points) => onChange(withPoints(run, points))} />
      <View
        accessibilityLiveRegion="polite"
        style={{ gap: 4, padding: 12, borderRadius: 8, backgroundColor: colors.surface2 }}
      >
        {next ? (
          <Txt size="small">
            <Txt size="small" bold>
              {t.count('De_WithMore', next.points)}:
            </Txt>{' '}
            {givenBy(next.steps, t.language).join(' · ')}
          </Txt>
        ) : (
          <Txt size="small" bold>
            {t('De_BonusAll')}
          </Txt>
        )}
        {left > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Txt size="small" tone="muted">
              {t('De_BonusLeft')}:
            </Txt>
            <Points value={left} />
          </View>
        )}
      </View>
      <Txt size="small" tone="muted">
        {t('De_BonusSteps')}
      </Txt>
      {waysOf.map((way, index) => (
        <Path key={way.key} way={way} count={layout[index] ?? 0} />
      ))}
      {guessed && (
        <Txt size="small" tone="muted">
          {t('De_BonusUnknown')}
        </Txt>
      )}
    </Card>
  );
}

function Amount({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const t = useText();
  const colors = useColors();
  // While one types, the field may be empty.
  const [typed, setTyped] = useState<string>();
  return (
    <View style={{ gap: 6 }}>
      <Txt size="small" bold>
        {t('De_BonusPoints')}
      </Txt>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <IconButton icon="minus" label={t('De_BonusLess')} disabled={value === 0} onPress={() => onChange(value - 1)} />
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            width: 104,
            minHeight: 48,
            paddingHorizontal: 12,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: colors.borderStrong,
            backgroundColor: colors.bg,
          }}
        >
          <Icon name="points" size={20} color={colors.violet} />
          <TextInput
            accessibilityLabel={t('De_BonusPoints')}
            accessibilityHint={t('De_BonusPointsHint')}
            keyboardType="number-pad"
            selectTextOnFocus
            maxLength={3}
            value={typed ?? String(value)}
            onChangeText={(text) => {
              const digits = text.replace(/\D/g, '');
              setTyped(digits && String(Math.min(allPoints, Number(digits))));
              onChange(Number(digits));
            }}
            onBlur={() => setTyped(undefined)}
            style={{ flex: 1, minWidth: 0, minHeight: 46, color: colors.text, fontSize: 17, fontWeight: '600' }}
          />
        </View>
        <IconButton
          icon="plus"
          label={t('De_BonusMore')}
          disabled={value === allPoints}
          onPress={() => onChange(value + 1)}
        />
        <Txt size="small" tone="muted">
          {t('De_BonusOf', allPoints)}
        </Txt>
      </View>
      <Txt size="small" tone="muted">
        {t('De_BonusPointsHint')}
      </Txt>
    </View>
  );
}

/** One way to spend points: what to take is bright, and its sum is under it. */
function Path({ way: { name, steps }, count }: { way: Way; count: number }) {
  const t = useText();
  const colors = useColors();
  const taken = steps.slice(0, count);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Txt bold tone={count === 0 ? 'muted' : undefined}>
          {say(name, t.language)}
        </Txt>
        {count > 0 && <Points value={taken.reduce((sum, { cost }) => sum + cost, 0)} />}
      </View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={t('De_Steps', count, steps.length)}
        style={{ flexDirection: 'row', gap: 4 }}
      >
        {steps.map(({ cost }, index) => {
          const has = index < count;
          return (
            <View
              // biome-ignore lint/suspicious/noArrayIndexKey: the same upgrade comes several times, always in this order.
              key={index}
              style={{
                flex: 1,
                height: 28,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 4,
                borderWidth: 1,
                borderColor: has ? 'transparent' : colors.border,
                backgroundColor: has ? colors.mint : 'transparent',
              }}
            >
              <Txt size="caption" bold={has} tone={has ? undefined : 'subtle'} style={has && { color: colors.bg }}>
                {String(cost)}
              </Txt>
            </View>
          );
        })}
      </View>
      {count > 0 && (
        <Txt size="small" tone="muted">
          {givenBy(taken, t.language).join(' · ')}
        </Txt>
      )}
    </View>
  );
}
