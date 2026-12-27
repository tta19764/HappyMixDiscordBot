import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  abilities,
  abilityPicture,
  firstFilter,
  goesInto,
  goldOfRun,
  grows,
  type Hero,
  heroes,
  heroesFor,
  heroOf,
  heroPicture,
  item,
  itemPicture,
  type Kind,
  kinds,
  type Level,
  leftOf,
  levels,
  reasons,
  type Step,
  say,
  souvenirs,
  stages,
  stepsOf,
  totalOf,
  troubles,
  withBought,
} from '@/features/dota-event/event';
import { partnersOf } from '@/features/dota-event/picks';
import { useServer, useText } from '../../server';
import { useColors } from '../../theme';
import { Badge, Bar, Button, Card, Empty, Icon, Input, Rows, Segments, Toggle, Txt } from '../../ui';
import { HeroRow, Picture, type Props, SouvenirPicture } from './parts';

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
        <HeroRow
          keys={found.map(({ key }) => key)}
          chosen={[run.hero]}
          onPress={(hero) => onChange({ ...run, hero })}
        />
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
              <Badge tone={hero.cogs ? 'plain' : 'good'}>
                {hero.cogs ? t.count('De_Price', hero.cogs) : t('De_IsFree')}
              </Badge>
              {hero.story && <Badge tone="warn">{t('De_Story')}</Badge>}
            </View>
          </View>
        </View>
        <Txt size="small" bold>
          {t('De_Level')}
        </Txt>
        <Segments
          value={run.level}
          options={(['low', 'high'] satisfies Level[]).map((level) => ({
            value: level,
            label: say(levels[level], t.language),
          }))}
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
                  {t('De_Into', say(item(into).name, t.language))}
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
        {partnersOf(hero.key, run.level).map(({ hero: key, winRate }) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            onPress={() => onChange({ ...run, hero: key })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}
          >
            <Picture url={heroPicture(key)} name={heroOf(key).name} width={48} height={27} />
            <Txt bold style={{ flex: 1 }}>
              {heroOf(key).name}
            </Txt>
            <Txt size="small" tone="muted">
              {t('De_Won', format.number(winRate))}
            </Txt>
          </Pressable>
        ))}
      </Card>
      <First hero={hero} onAll={() => onChange({ ...run, part: 'souvenirs' })} />
      <Learn hero={hero} />
    </>
  );
}

/** The souvenirs to take at the start of a run. */
function First({ hero, onAll }: { hero: Hero; onAll: () => void }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ gap: 2 }}>
        <Txt bold>{t('De_Souvenirs')}</Txt>
        <Txt size="small" tone="muted">
          {t('De_SouvenirsLead')}
        </Txt>
      </View>
      {hero.souvenirs.slice(0, 5).map(({ key, winRate }) => {
        const found = souvenirs.find((one) => one.key === key);
        return (
          found && (
            <View key={key} style={{ flexDirection: 'row', gap: 12 }}>
              <SouvenirPicture souvenir={found} />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt bold>{say(found.name, t.language)}</Txt>
                <Txt size="small" tone="mint">
                  {t('De_Won', format.number(winRate))}
                </Txt>
                <Txt size="small" tone="muted">
                  {found.text[t.language]}
                </Txt>
              </View>
            </View>
          )
        );
      })}
      <Button onPress={onAll}>{t('De_AllSouvenirs')}</Button>
    </Card>
  );
}

/** Which skills to learn, and what to make stronger. */
function Learn({ hero }: { hero: Hero }) {
  const t = useText();
  const nameOf = (key: string) => say(abilities[key]?.name ?? key, t.language);
  return (
    <>
      <Card style={{ gap: 12 }}>
        <View style={{ gap: 2 }}>
          <Txt bold>{t('De_Skills')}</Txt>
          <Txt size="small" tone="muted">
            {t('De_SkillsLead')}
          </Txt>
        </View>
        {[...new Set(hero.skills)].map((key) => (
          <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Picture url={abilityPicture(key)} name={nameOf(key)} width={40} height={40} />
            <Txt bold style={{ flex: 1 }}>
              {nameOf(key)}
            </Txt>
            <Txt tone="muted">{hero.skills.flatMap((one, index) => (one === key ? [index + 1] : [])).join(', ')}</Txt>
          </View>
        ))}
      </Card>
      <Card style={{ gap: 12 }}>
        <View style={{ gap: 2 }}>
          <Txt bold>{t('De_Augments')}</Txt>
          <Txt size="small" tone="muted">
            {t('De_AugmentsLead')}
          </Txt>
        </View>
        {hero.augments.map(({ skill, what, share }) => (
          <View key={skill + what} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Picture url={abilityPicture(skill)} name={nameOf(skill)} width={40} height={40} />
            <View style={{ flex: 1 }}>
              <Txt bold>{nameOf(skill)}</Txt>
              <Txt size="small" tone="muted">
                {t(grows[what])}
              </Txt>
            </View>
            <Txt tone="muted">{share}%</Txt>
          </View>
        ))}
      </Card>
    </>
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
  const { name: called, event, parts } = item(step.key);
  const name = say(called, t.language);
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
          {t('De_Share', step.share, say(stages[step.stage - 1]?.name ?? '', t.language))}
          {step.from.length > 0
            ? `. ${t('De_Saved', step.from.map((key) => say(item(key).name, t.language)).join(', '))}`
            : ''}
        </Txt>
        {parts.length > 0 && (
          <Txt size="caption" tone="subtle">
            {parts.map((part) => say(part.name, t.language)).join(' + ')}
          </Txt>
        )}
      </View>
    </Pressable>
  );
}

function Small({ item: key, title, children }: { item: string; title?: string; children?: ReactNode }) {
  const t = useText();
  const { cost } = item(key);
  const name = say(item(key).name, t.language);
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
