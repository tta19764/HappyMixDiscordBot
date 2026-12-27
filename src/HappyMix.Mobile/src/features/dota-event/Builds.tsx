import { Image } from 'expo-image';
import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import {
  firstFilter,
  goesInto,
  goldOfRun,
  type Hero,
  heroes,
  heroesFor,
  heroPicture,
  item,
  itemPicture,
  type Kind,
  kinds,
  type Level,
  leftOf,
  levels,
  type Run,
  reasons,
  type Step,
  stages,
  stepsOf,
  totalOf,
  troubles,
  withBought,
} from '@/features/dota-event/event';
import { useServer, useText } from '../../server';
import { useColors } from '../../theme';
import { Badge, Bar, Card, Empty, Icon, Input, Rows, Segments, Toggle, Txt } from '../../ui';

interface Props {
  run: Run;
  onChange: (run: Run) => void;
}

/** What to buy with every hero, taken from the runs that won. */
export function Builds({ run, onChange }: Props) {
  const hero = heroes.find(({ key }) => key === run.hero);
  return (
    <>
      <Heroes run={run} onChange={onChange} />
      {hero && <Build hero={hero} run={run} onChange={onChange} />}
    </>
  );
}

function Heroes({ run, onChange }: Props) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const [filter, setFilter] = useState(firstFilter);
  const found = heroesFor(filter, run.level);
  return (
    <Card style={{ gap: 12 }}>
      <Input
        label={t('De_FindHero')}
        value={filter.search}
        onChangeText={(search) => setFilter({ ...filter, search })}
      />
      <Segments
        value={filter.kind}
        options={[
          { value: 'all' as const, label: t('De_KindAll') },
          ...(Object.keys(kinds) as Kind[]).map((kind) => ({ value: kind, label: t(kinds[kind]) })),
        ]}
        onChange={(kind) => setFilter({ ...filter, kind })}
      />
      <Toggle label={t('De_Free')} value={filter.free} onChange={(free) => setFilter({ ...filter, free })} />
      {found.length > 0 && (
        <Txt size="caption" tone="subtle">
          {t('De_HeroesHint')}
        </Txt>
      )}
      {found.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }}>
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16 }}>
            {found.map((hero) => {
              const open = hero.key === run.hero;
              return (
                <Pressable
                  key={hero.key}
                  accessibilityRole="button"
                  accessibilityLabel={hero.name}
                  accessibilityState={{ selected: open }}
                  onPress={() => onChange({ ...run, hero: hero.key })}
                  style={({ pressed }) => ({
                    width: 104,
                    borderRadius: 8,
                    borderWidth: 2,
                    borderColor: open ? colors.brand : colors.border,
                    backgroundColor: colors.surface2,
                    overflow: 'hidden',
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <Image
                    source={{ uri: heroPicture(hero.key) }}
                    contentFit="cover"
                    accessible={false}
                    style={{ width: '100%', aspectRatio: 16 / 9 }}
                  />
                  <View style={{ paddingHorizontal: 8, paddingVertical: 5 }}>
                    <Txt size="caption" bold lines={1}>
                      {hero.name}
                    </Txt>
                    <Txt size="caption" tone="muted">
                      {format.number(hero.winRate)}%
                    </Txt>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      ) : (
        <Empty title={t('De_NoHero')} body={t('De_NoHeroBody')} />
      )}
    </Card>
  );
}

function Build({ hero, run, onChange }: Props & { hero: Hero }) {
  const t = useText();
  const { format } = useServer();
  const build = hero[run.level];
  const bought = run.bought[hero.key] ?? [];
  const steps = stepsOf(build);
  const total = totalOf(steps);
  const left = leftOf(steps, bought);
  return (
    <>
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Picture url={heroPicture(hero.key)} name={hero.name} width={92} height={52} />
          <View style={{ flex: 1, gap: 6 }}>
            <Txt size="heading">{hero.name}</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Badge>{t(kinds[hero.kind])}</Badge>
              <Badge tone={hero.cogs ? 'plain' : 'good'}>{hero.cogs ? t('De_Price', hero.cogs) : t('De_IsFree')}</Badge>
              {hero.story && <Badge tone="warn">{t('De_Story')}</Badge>}
            </View>
          </View>
        </View>
        <Txt size="small" bold>
          {t('De_Level')}
        </Txt>
        <Segments
          value={run.level}
          options={(['low', 'high'] satisfies Level[]).map((level) => ({ value: level, label: levels[level] }))}
          onChange={(level) => onChange({ ...run, level })}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
          <Gold label={t('De_Total')} value={total} />
          <Gold label={t('De_Left')} value={left} />
        </View>
        <Bar good value={1 - left / total} />
        <Txt size="small" tone="muted">
          {total > goldOfRun ? `${t('De_TooMuch', format.number(goldOfRun))} ` : ''}
          {t('De_Won', format.number(build.winRate))} · {t('De_From', format.number(build.games))}
        </Txt>
      </Card>
      <Txt size="heading">{t('De_Order')}</Txt>
      <Rows>
        {steps.map((step, index) => (
          <Row
            key={step.key}
            step={step}
            place={index + 1}
            bought={bought.includes(step.key)}
            onToggle={() => onChange(withBought(run, step.key))}
          />
        ))}
      </Rows>
      <Card style={{ gap: 14 }}>
        <View style={{ gap: 2 }}>
          <Txt bold>{t('De_Start')}</Txt>
          <Txt size="small" tone="muted">
            {t('De_StartLead')}
          </Txt>
        </View>
        {build.first.map(({ item: key }) => {
          const into = goesInto(key, build);
          return (
            <Small key={key} item={key}>
              {into && (
                <Txt size="caption" tone="mint">
                  {t('De_Into', item(into).name)}
                </Txt>
              )}
            </Small>
          );
        })}
      </Card>
      <Card style={{ gap: 14 }}>
        <Txt bold>{t('De_Swaps')}</Txt>
        {build.swaps.map(({ trouble, item: key }) => (
          <Small key={trouble} item={key} title={t(troubles[trouble])} />
        ))}
      </Card>
      <Card style={{ gap: 4 }}>
        <Txt bold>{t('De_Partners')}</Txt>
        {hero.partners.map(({ hero: key, winRate }) => {
          const partner = heroes.find((one) => one.key === key);
          return (
            partner && (
              <Pressable
                key={key}
                accessibilityRole="button"
                onPress={() => onChange({ ...run, hero: key })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}
              >
                <Picture url={heroPicture(key)} name={partner.name} width={48} height={27} />
                <Txt bold style={{ flex: 1 }}>
                  {partner.name}
                </Txt>
                <Txt size="small" tone="muted">
                  {t('De_Won', format.number(winRate))}
                </Txt>
              </Pressable>
            )
          );
        })}
      </Card>
      <Card style={{ gap: 10 }}>
        <Txt bold>{t('De_Souvenirs')}</Txt>
        {hero.souvenirs.map(({ name, winRate }) => (
          <View key={name} style={{ flexDirection: 'row', gap: 12 }}>
            <Txt style={{ flex: 1 }}>{name}</Txt>
            <Txt size="small" tone="muted">
              {t('De_Won', format.number(winRate))}
            </Txt>
          </View>
        ))}
      </Card>
    </>
  );
}

/** A picture of the game, or the first letter where the game's site has none. */
function Picture({ url, name, width, height }: { url: string | null; name: string; width: number; height: number }) {
  const colors = useColors();
  const [broken, setBroken] = useState(false);
  return (
    <View
      style={{
        width,
        height,
        borderRadius: 4,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surface2,
      }}
    >
      {url && !broken ? (
        <Image
          source={{ uri: url }}
          contentFit="cover"
          accessible={false}
          onError={() => setBroken(true)}
          style={{ width: '100%', height: '100%' }}
        />
      ) : (
        <Txt size="caption" tone="subtle">
          {name[0]}
        </Txt>
      )}
    </View>
  );
}

function Gold({ label, value, was }: { label?: string; value: number; was?: number }) {
  const colors = useColors();
  const { format } = useServer();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {label && <Txt tone="muted">{label}: </Txt>}
      {was !== undefined && (
        <Txt size="small" tone="subtle" style={{ textDecorationLine: 'line-through' }}>
          {format.number(was)}
        </Txt>
      )}
      <Icon name="coin" size={16} color={colors.warn} />
      <Txt bold>{format.number(value)}</Txt>
    </View>
  );
}

function Row({ step, place, bought, onToggle }: { step: Step; place: number; bought: boolean; onToggle: () => void }) {
  const t = useText();
  const colors = useColors();
  const { name, event, parts } = item(step.key);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`${t('De_Bought')}: ${name}`}
      accessibilityState={{ checked: bought }}
      onPress={onToggle}
      style={{ flexDirection: 'row', gap: 12, padding: 14, backgroundColor: bought ? colors.mintTint : 'transparent' }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: bought ? 'transparent' : colors.borderStrong,
          backgroundColor: bought ? colors.brand : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {bought ? <Icon name="check" color={colors.brandInk} /> : <Txt bold>{String(place)}</Txt>}
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Picture url={itemPicture(step.key)} name={name} width={44} height={32} />
          <Txt bold style={{ flex: 1 }}>
            {name}
          </Txt>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <Gold value={step.pay} was={step.pay < step.cost ? step.cost : undefined} />
          {event && <Badge tone="info">{t('De_Only')}</Badge>}
        </View>
        <Txt>{reasons[step.key]?.[t.language]}</Txt>
        <Txt size="small" tone="muted">
          {t('De_Share', step.share, stages[step.stage - 1]?.name ?? '')}
          {step.from.length > 0 ? `. ${t('De_Saved', step.from.map((key) => item(key).name).join(', '))}` : ''}
        </Txt>
        {parts.length > 0 && (
          <Txt size="caption" tone="subtle">
            {parts.map((part) => part.name).join(' + ')}
          </Txt>
        )}
      </View>
    </Pressable>
  );
}

function Small({ item: key, title, children }: { item: string; title?: string; children?: ReactNode }) {
  const t = useText();
  const { name, cost } = item(key);
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Picture url={itemPicture(key)} name={name} width={44} height={32} />
      <View style={{ flex: 1, gap: 2 }}>
        {title && (
          <Txt size="small" tone="muted">
            {title}
          </Txt>
        )}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Txt bold style={{ flex: 1 }}>
            {name}
          </Txt>
          <Gold value={cost} />
        </View>
        <Txt size="small" tone="muted">
          {reasons[key]?.[t.language]}
        </Txt>
        {children}
      </View>
    </View>
  );
}
