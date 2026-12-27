import { Pressable, View } from 'react-native';
import { firstRun, say, withPoints } from '@/features/dota-event/event';
import { spentOn, stepsNext, stepWords, type Way, waysOf, wayWords } from '@/features/dota-event/upgrades';
import { useText } from '../../server';
import { useColors } from '../../theme';
import { Button, Card, Icon, Txt } from '../../ui';
import { Fold } from '../parts';
import { Have, type HeroProps, Points } from './parts';

/** The upgrades that points open: the next ones first, all of them folded. */
export function Upgrades({ hero, run, onChange }: HeroProps) {
  const t = useText();
  const next = stepsNext(hero[run.level], run.points, 3);
  const spent = spentOn(run.points);
  return (
    <>
      <Card style={{ gap: 14 }}>
        <View style={{ gap: 4 }}>
          <Txt bold>{t('De_UpgradesNext')}</Txt>
          <Txt size="small" tone="muted">
            {t('De_UpgradesLead')}
          </Txt>
          {spent > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Txt size="small" tone="muted">
                {t('De_Marked')}:
              </Txt>
              <Points value={spent} />
            </View>
          )}
        </View>
        {next.length === 0 && <Txt bold>{t('De_HaveAll')}</Txt>}
        {next.map(({ way, step, points, share }) => {
          const found = waysOf[way];
          const one = found?.steps[step];
          if (!found || !one) return null;
          const place = `${say(found.name, t.language)}, ${t('De_Step', step + 1)}`;
          return (
            <View key={`${way}-${step}`} style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1, gap: 3 }}>
                <Txt bold>{stepWords(one, t.language)}</Txt>
                <Txt size="small" tone="muted">
                  {place}
                </Txt>
                <Points value={points} />
                <Txt size="small" tone="muted">
                  {t('De_Taken', share)}
                </Txt>
              </View>
              <Have name={place} onPress={() => onChange(withPoints(run, way, step + 1))} />
            </View>
          );
        })}
      </Card>
      <Fold title={t('De_AllUpgrades')}>
        <Txt size="small" tone="muted">
          {t('De_AllUpgradesLead')}
        </Txt>
        {spent > 0 && <Button onPress={() => onChange({ ...run, points: firstRun.points })}>{t('De_Clear')}</Button>}
        {waysOf.map((one, index) => (
          <Path
            key={one.key}
            way={one}
            open={run.points[index] ?? 0}
            onPress={(step) => onChange(withPoints(run, index, step))}
          />
        ))}
      </Fold>
    </>
  );
}

/** One way to spend points: eight steps, each needs the one before. */
function Path({ way, open, onPress }: { way: Way; open: number; onPress: (step: number) => void }) {
  const t = useText();
  const colors = useColors();
  const name = say(way.name, t.language);
  return (
    <View style={{ gap: 6, paddingTop: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Txt bold>{name}</Txt>
        <Txt size="small" tone="muted">
          {t('De_Steps', open, way.steps.length)}
        </Txt>
      </View>
      <Txt size="small" tone="muted">
        {wayWords[way.key]?.[t.language]}
      </Txt>
      {way.steps.map((step, index) => {
        const has = index < open;
        return (
          <Pressable
            // biome-ignore lint/suspicious/noArrayIndexKey: the same upgrade comes several times, always in this order.
            key={index}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: has }}
            accessibilityLabel={`${name}, ${t('De_Step', index + 1)}: ${stepWords(step, t.language)}`}
            onPress={() => onPress(index + 1)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: 46,
              paddingHorizontal: 10,
              borderRadius: 8,
              backgroundColor: has ? colors.mintTint : 'transparent',
            }}
          >
            <View
              style={{
                width: 26,
                height: 26,
                borderRadius: 13,
                borderWidth: 1,
                borderColor: has ? 'transparent' : colors.borderStrong,
                backgroundColor: has ? colors.brand : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {has ? (
                <Icon name="check" size={14} color={colors.brandInk} />
              ) : (
                <Txt size="caption">{String(index + 1)}</Txt>
              )}
            </View>
            <Txt size="small" style={{ flex: 1 }}>
              {stepWords(step, t.language)}
            </Txt>
            <Points value={step.cost} />
          </Pressable>
        );
      })}
    </View>
  );
}
