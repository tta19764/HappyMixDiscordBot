import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { firstRun, heroOf, heroPicture, levels, rules, say, withOpened } from '@/features/dota-event/event';
import {
  allPoints,
  cogsFor,
  cogTips,
  forCogs,
  nextStep,
  planFor,
  pointsFor,
  spentOn,
  stepWords,
  type Way,
  waysOf,
  wayWords,
} from '@/features/dota-event/upgrades';
import { Choice } from '../../pickers';
import { useServer, useText } from '../../server';
import { useColors } from '../../theme';
import { Badge, Button, Card, Icon, Input, Txt } from '../../ui';
import { Fold } from '../parts';
import { HeroChooser, Picture, type Props } from './parts';

/** Cogs: where they come from, what to spend them on, and a planner of upgrades. */
export function Cogs({ run, onChange }: Props) {
  const t = useText();
  const [form, , first] = rules.cogs;
  const earned = [
    ['De_CogsForm', `+${form}`],
    ['De_CogsStar', '+1'],
    ['De_CogsFirst', `+${first}`],
    ['De_CogsLevel', `+${rules.cogsMore[0]}%`],
    ['De_CogsParty', `+${rules.cogsMore[1]}%`],
  ] as const;
  return (
    <>
      <Card style={{ gap: 10 }}>
        <Txt bold>{t('De_CogsTips')}</Txt>
        {cogTips.map((tip, index) => (
          <View key={tip.en} style={{ flexDirection: 'row', gap: 10 }}>
            <Txt bold tone="mint">
              {String(index + 1)}
            </Txt>
            <Txt style={{ flex: 1 }}>{tip[t.language]}</Txt>
          </View>
        ))}
      </Card>
      <Card style={{ gap: 10 }}>
        <Txt bold>{t('De_Cogs')}</Txt>
        {earned.map(([key, value]) => (
          <View key={key} style={{ flexDirection: 'row', gap: 12 }}>
            <Txt tone="muted" style={{ flex: 1 }}>
              {t(key)}
            </Txt>
            <Txt bold>{value}</Txt>
          </View>
        ))}
      </Card>
      <Planner run={run} onChange={onChange} />
      <ToOpen run={run} onChange={onChange} />
    </>
  );
}

function Planner({ run, onChange }: Props) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const spent = spentOn(run.points);
  const [cogs, setCogs] = useState(() => (spent > 0 ? String(cogsFor(spent)) : ''));
  const hero = heroOf(run.hero);
  const build = hero[run.level];
  const budget = pointsFor(Number(cogs) || 0);
  const next = nextStep(build, run.points);
  const way = next && waysOf[next.way];
  const step = next && way?.steps[next.step];
  const price = (value: number) => t.count('De_Price', value, format.number(value));
  return (
    <>
      <Card style={{ gap: 12 }}>
        <View style={{ gap: 2 }}>
          <Txt size="heading">{t('De_Planner')}</Txt>
          <Txt size="small" tone="muted">
            {t('De_PlannerLead')}
          </Txt>
        </View>
        <Input
          label={t('De_MyCogs')}
          hint={t('De_MyCogsHint', t.count('De_Points', budget))}
          keyboardType="number-pad"
          maxLength={5}
          value={cogs}
          onChangeText={(text) => setCogs(text.replace(/\D/g, ''))}
        />
        <HeroChooser run={run} onChange={onChange} />
        <Button
          kind="primary"
          disabled={budget === 0}
          onPress={() => onChange({ ...run, points: planFor(build, budget) })}
        >
          {t('De_Fill', hero.name)}
        </Button>
        {spent > 0 && <Button onPress={() => onChange({ ...run, points: firstRun.points })}>{t('De_Clear')}</Button>}
        <Txt>
          {t('De_Spent')}:{' '}
          <Txt bold>
            {t.count('De_Points', spent)} · {price(cogsFor(spent))}
          </Txt>
        </Txt>
        {spent < allPoints && (
          <Txt>
            {t('De_NextPoint')}: <Txt bold>{price(cogsFor(spent + 1) - cogsFor(spent))}</Txt>
          </Txt>
        )}
        {spent > budget && cogs !== '' && (
          <Txt size="small" tone="warn">
            {t('De_OverSpent', price(cogsFor(spent) - (Number(cogs) || 0)))}
          </Txt>
        )}
        {next && way && step && (
          <View style={{ padding: 12, gap: 3, borderRadius: 8, backgroundColor: colors.mintTint }}>
            <Txt size="small" bold tone="mint">
              {t('De_NextStep')}
            </Txt>
            <Txt>
              {t(
                'De_NextStepText',
                say(way.name, t.language),
                next.step + 1,
                stepWords(step, t.language),
                next.share,
                hero.name,
              )}
            </Txt>
          </View>
        )}
      </Card>
      {waysOf.map((one, index) => (
        <Path
          key={one.key}
          way={one}
          open={run.points[index] ?? 0}
          onChange={(open) =>
            onChange({ ...run, points: run.points.map((old, place) => (place === index ? open : old)) })
          }
        />
      ))}
    </>
  );
}

/** One way to spend points: eight steps, each needs the one before. */
function Path({ way, open, onChange }: { way: Way; open: number; onChange: (open: number) => void }) {
  const t = useText();
  const colors = useColors();
  const name = say(way.name, t.language);
  return (
    <Fold title={`${name} · ${t('De_Steps', open, way.steps.length)}`}>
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
            // Pressing the last open step closes it.
            onPress={() => onChange(index + 1 === open ? index : index + 1)}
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
            <Txt size="caption" tone="subtle">
              {t.count('De_Points', step.cost)}
            </Txt>
          </Pressable>
        );
      })}
    </Fold>
  );
}

function ToOpen({ run, onChange }: Props) {
  const t = useText();
  const { format } = useServer();
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        <Txt bold>{t('De_ToOpen')}</Txt>
        <Txt size="small" tone="muted">
          {t('De_ToOpenLead', say(levels[run.level], t.language))}
        </Txt>
      </View>
      {forCogs(run.level).map((hero) => {
        const have = run.opened.includes(hero.key);
        return (
          <Choice
            key={hero.key}
            label={hero.name}
            hint={t('De_Won', format.number(hero[run.level].winRate))}
            selected={have}
            before={<Picture url={heroPicture(hero.key)} name={hero.name} width={56} height={32} />}
            after={
              <Badge tone={have ? 'good' : 'plain'}>{have ? t('De_HaveHero') : t.count('De_Price', hero.cogs)}</Badge>
            }
            onPress={() => onChange(withOpened(run, hero.key))}
          />
        );
      })}
    </Card>
  );
}
