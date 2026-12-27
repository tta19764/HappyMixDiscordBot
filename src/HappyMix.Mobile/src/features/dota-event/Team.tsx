import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  firstFilter,
  heroesFor,
  heroOf,
  kinds,
  type Level,
  levels,
  mostTeammates,
  say,
  withOpened,
  withTeammate,
} from '@/features/dota-event/event';
import { bestWith, missingIn, picksFor } from '@/features/dota-event/picks';
import { forCogs } from '@/features/dota-event/upgrades';
import { useServer, useText } from '../../server';
import { Badge, Button, Card, Empty, Icon, IconButton, Input, Rows, Segments, Toggle, Txt } from '../../ui';
import { Chooser, HeroPicture, HeroRow, type Props } from './parts';

const shownFirst = 6;

/** Whom to take when the teammates have already chosen. */
export function Team({ run, onChange }: Props) {
  return (
    <>
      <Mates run={run} onChange={onChange} />
      <Picks run={run} onChange={onChange} />
    </>
  );
}

function Mates({ run, onChange }: Props) {
  const t = useText();
  const [search, setSearch] = useState('');
  const found = heroesFor({ ...firstFilter, search }, run.level);
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Txt size="heading">{t('De_TeamTitle')}</Txt>
        <Txt size="small" tone="muted">
          {t('De_TeamLead')}
        </Txt>
      </View>
      {run.team.map(heroOf).map(({ key, name, kind }) => (
        <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <HeroPicture hero={key} width={64} />
          <View style={{ flex: 1 }}>
            <Txt bold>{name}</Txt>
            <Txt size="caption" tone="muted">
              {t(kinds[kind])}
            </Txt>
          </View>
          <IconButton icon="close" label={t('De_TeamRemove', name)} onPress={() => onChange(withTeammate(run, key))} />
        </View>
      ))}
      {run.team.length > 0 && <Button onPress={() => onChange({ ...run, team: [] })}>{t('De_TeamClear')}</Button>}
      {run.team.length < mostTeammates && (
        <>
          <Input label={t('De_FindHero')} value={search} onChangeText={setSearch} />
          {found.length > 0 ? (
            <HeroRow
              keys={found.map(({ key }) => key)}
              chosen={run.team}
              onPress={(key) => {
                onChange(withTeammate(run, key));
                setSearch('');
              }}
            />
          ) : (
            <Empty title={t('De_NoHero')} body={t('De_NoHeroBody')} />
          )}
        </>
      )}
    </Card>
  );
}

function Picks({ run, onChange }: Props) {
  const t = useText();
  const { format } = useServer();
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [all, setAll] = useState(false);
  const found = picksFor(run, onlyOpen);
  const missing = missingIn(run.team).map((kind) => t(kinds[kind]));
  return (
    <>
      <View style={{ gap: 10 }}>
        <View style={{ gap: 2 }}>
          <Txt size="heading">{t('De_Picks')}</Txt>
          <Txt size="small" tone="muted">
            {t(run.team.length > 0 ? 'De_PicksLead' : 'De_PicksFirst')}
          </Txt>
        </View>
        <Segments
          value={run.level}
          options={(['low', 'high'] satisfies Level[]).map((level) => ({
            value: level,
            label: say(levels[level], t.language),
          }))}
          onChange={(level) => onChange({ ...run, level })}
        />
        <Toggle label={t('De_PicksOpen')} value={onlyOpen} onChange={setOnlyOpen} />
        <Chooser
          label={t('De_MyHeroes')}
          icon="check"
          lead={t('De_ToOpenLead', say(levels[run.level], t.language))}
          find={t('De_FindName')}
          many
          chosen={run.opened}
          options={(search) =>
            forCogs(run.level)
              .filter(({ name }) => name.toLowerCase().includes(search.trim().toLowerCase()))
              .map((hero) => ({
                key: hero.key,
                name: hero.name,
                hint: t('De_Won', format.number(hero[run.level].winRate)),
                picture: <HeroPicture hero={hero.key} />,
                after: run.opened.includes(hero.key) ? (
                  <Badge tone="good">{t('De_HaveHero')}</Badge>
                ) : (
                  <Badge>{t.count('De_Price', hero.cogs)}</Badge>
                ),
              }))
          }
          onChoose={(key) => onChange(withOpened(run, key))}
        />
        {run.team.length > 0 && (
          <Txt bold>{missing.length > 0 ? t('De_Missing', missing.join(', ')) : t('De_Whole')}</Txt>
        )}
      </View>
      <Rows>
        {found.slice(0, all ? found.length : shownFirst).map((one, index) => {
          const { hero, winRate, pairs, fills } = one;
          const best = bestWith(one, run.level);
          return (
            <Pressable
              key={hero.key}
              accessibilityRole="button"
              onPress={() => onChange({ ...run, hero: hero.key, part: 'mine' })}
              style={({ pressed }) => ({ padding: 14, gap: 8, opacity: pressed ? 0.7 : 1 })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <HeroPicture hero={hero.key} />
                <Txt bold style={{ flex: 1 }}>
                  {index + 1}. {hero.name}
                </Txt>
                <Txt bold>{format.number(winRate)}%</Txt>
                <Icon name="next" size={18} />
              </View>
              <View style={{ flexDirection: 'row' }}>
                <Badge tone={fills ? 'good' : 'plain'}>
                  {fills ? t('De_Fills', t(kinds[fills])) : t(kinds[hero.kind])}
                </Badge>
              </View>
              {pairs.length > 0 && (
                <Txt size="small" tone="muted">
                  {pairs.map((pair) => t('De_With', heroOf(pair.hero).name, format.number(pair.winRate))).join(' · ')}
                </Txt>
              )}
              {best && (
                <Txt size="small" tone="mint">
                  {t('De_Better', format.number(best.more), heroOf(best.hero).name)}
                </Txt>
              )}
            </Pressable>
          );
        })}
      </Rows>
      {!all && found.length > shownFirst && (
        <Button onPress={() => setAll(true)}>{t('De_ShowAll', found.length)}</Button>
      )}
    </>
  );
}
