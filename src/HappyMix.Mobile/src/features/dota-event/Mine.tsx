import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import { augmentsHad, augmentsNext, effectOf, souvenirsNext, souvenirsToAdd } from '@/features/dota-event/advice';
import {
  type Augment,
  abilities,
  abilityPicture,
  augmentKey,
  grows,
  heroOf,
  item,
  kinds,
  type Level,
  levels,
  say,
  souvenirOf,
  souvenirs,
  withAugment,
  withLearned,
  withSouvenir,
} from '@/features/dota-event/event';
import { partnersOf } from '@/features/dota-event/picks';
import { useServer, useText } from '../../server';
import { useColors } from '../../theme';
import { Badge, Button, Card, Icon, Segments, Txt } from '../../ui';
import { Fold } from '../parts';
import { Items } from './Items';
import { Bonuses } from './Points';
import {
  Chooser,
  Have,
  HeroChooser,
  HeroPicture,
  type HeroProps,
  Own,
  Picture,
  type Props,
  Raised,
  SouvenirPicture,
} from './parts';

const shown = 3;
const shownAugments = 5;

/** Everything about the hero one plays: what to look for next, without what is already there. */
export function Mine({ run, onChange }: Props) {
  const t = useText();
  const { format } = useServer();
  const hero = heroOf(run.hero);
  const build = hero[run.level];
  const props = { hero, run, onChange };
  return (
    <>
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <HeroPicture hero={hero.key} width={92} />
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
        <HeroChooser run={run} onChange={onChange} />
        <Segments
          value={run.level}
          options={(['low', 'high'] satisfies Level[]).map((level) => ({
            value: level,
            label: say(levels[level], t.language),
          }))}
          onChange={(level) => onChange({ ...run, level })}
        />
        <Txt size="small" tone="muted">
          {t('De_Won', format.number(build.winRate))} · {t('De_From', format.number(build.games))}
        </Txt>
      </Card>
      <Items key={hero.key} {...props} />
      <Taken {...props} />
      <Skills {...props} />
      <Augments {...props} />
      <Bonuses {...props} />
      <Fold title={t('De_Partners')}>
        {partnersOf(hero.key, run.level).map(({ hero: key, winRate }) => (
          <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40 }}>
            <HeroPicture hero={key} width={48} />
            <Txt bold style={{ flex: 1 }}>
              {heroOf(key).name}
            </Txt>
            <Txt size="small" tone="muted">
              {t('De_Won', format.number(winRate))}
            </Txt>
          </View>
        ))}
        <Button onPress={() => onChange({ ...run, part: 'team' })}>{t('De_ToTeam')}</Button>
      </Fold>
    </>
  );
}

const Part = ({ title, lead, children }: { title: string; lead: string; children: ReactNode }) => (
  <Card style={{ gap: 14 }}>
    <View style={{ gap: 2 }}>
      <Txt bold>{title}</Txt>
      <Txt size="small" tone="muted">
        {lead}
      </Txt>
    </View>
    {children}
  </Card>
);

function Taken({ hero, run, onChange }: HeroProps) {
  const t = useText();
  const { format } = useServer();
  const next = souvenirsNext(hero, run).slice(0, shown);
  const own = souvenirs.filter(({ key }) => run.souvenirs.includes(key));
  const toggle = (key: string) => onChange(withSouvenir(run, key));
  return (
    <Part title={t('De_Souvenirs')} lead={t('De_SouvenirsLead')}>
      {next.map(({ key, winRate }) => {
        const found = souvenirs.find((one) => one.key === key);
        if (!found) return null;
        const name = say(found.name, t.language);
        return (
          <View key={key} style={{ flexDirection: 'row', gap: 12 }}>
            <SouvenirPicture souvenir={found} />
            <View style={{ flex: 1, gap: 2 }}>
              <Txt bold>{name}</Txt>
              <Txt size="small" tone="mint">
                {t('De_Won', format.number(winRate))}
              </Txt>
              <Txt size="small" tone="muted">
                {found.text[t.language]}
              </Txt>
            </View>
            <Have name={name} onPress={() => toggle(key)} />
          </View>
        );
      })}
      {own.length > 0 && (
        <Txt size="small" bold>
          {t('De_YouHave')}
        </Txt>
      )}
      {own.map((one) => (
        <Own
          key={one.key}
          picture={<SouvenirPicture souvenir={one} />}
          name={say(one.name, t.language)}
          hint={one.text[t.language]}
          note={effectOf(hero, run, one.key, t, t.language)}
          onDrop={() => toggle(one.key)}
        />
      ))}
      <Chooser
        label={t('De_AddSouvenir')}
        icon="plus"
        find={t('De_FindSouvenir')}
        options={(search) =>
          souvenirsToAdd(run, search).map((one) => ({
            key: one.key,
            name: say(one.name, t.language),
            hint: one.text[t.language],
            picture: <SouvenirPicture souvenir={one} />,
          }))
        }
        onChoose={toggle}
      />
    </Part>
  );
}

function Skills({ hero, run, onChange }: HeroProps) {
  const t = useText();
  const colors = useColors();
  const nameOf = (key: string) => say(abilities[key]?.name ?? key, t.language);
  const learned = run.learned[hero.key] ?? 0;
  const next = hero.skills[learned];
  return (
    <Part title={t('De_Skills')} lead={t('De_SkillsLead')}>
      <Txt bold>{next ? t('De_SkillNext', nameOf(next)) : t('De_HaveAll')}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 }}>
        {hero.skills.map((key, index) => {
          const has = index < learned;
          return (
            <Pressable
              // biome-ignore lint/suspicious/noArrayIndexKey: a skill comes several times, and the order never changes.
              key={index}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: has }}
              accessibilityLabel={`${index + 1}. ${nameOf(key)}`}
              onPress={() => onChange(withLearned(run, index + 1))}
              style={{
                width: '20%',
                alignItems: 'center',
                gap: 4,
                paddingVertical: 6,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: index === learned ? colors.brand : 'transparent',
                backgroundColor: index === learned ? colors.surface2 : 'transparent',
                opacity: has ? 0.45 : 1,
              }}
            >
              <Picture url={abilityPicture(key)} name={nameOf(key)} width={42} height={42} />
              {has ? (
                <Icon name="check" size={16} />
              ) : (
                <Txt size="caption" bold={index === learned}>
                  {String(index + 1)}
                </Txt>
              )}
            </Pressable>
          );
        })}
      </View>
    </Part>
  );
}

function Augments({ hero, run, onChange }: HeroProps) {
  const t = useText();
  const [all, setAll] = useState(false);
  const next = augmentsNext(hero, run);
  const own = augmentsHad(hero, run);
  const skillOf = ({ skill, souvenir }: Augment) =>
    say((souvenir ? souvenirOf(skill) : abilities[skill])?.name ?? skill, t.language);
  const nameOf = (one: Augment) => `${skillOf(one)}: ${t(grows[one.what])}`;
  return (
    <Part title={t('De_Augments')} lead={t('De_AugmentsLead')}>
      {next.length === 0 && <Txt bold>{t('De_HaveAll')}</Txt>}
      {next.slice(0, all ? next.length : shownAugments).map((one) => (
        <View key={augmentKey(one)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {one.souvenir ? (
            <SouvenirPicture souvenir={souvenirOf(one.skill)} width={40} />
          ) : (
            <Picture url={abilityPicture(one.skill)} name={skillOf(one)} width={40} height={40} />
          )}
          <View style={{ flex: 1 }}>
            <Txt bold>{nameOf(one)}</Txt>
            <Raised thing={one} />
            <Txt size="small" tone="muted">
              {[
                !one.by?.length && (one.souvenir ? t('De_Owners', one.share) : `${one.share}%`),
                one.holder && t('De_Holder', say(item(one.holder).name, t.language)),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Txt>
          </View>
          <Have name={nameOf(one)} onPress={() => onChange(withAugment(run, augmentKey(one)))} />
        </View>
      ))}
      {!all && next.length > shownAugments && (
        <Button onPress={() => setAll(true)}>{t('De_ShowAll', next.length)}</Button>
      )}
      {own.length > 0 && (
        <Txt size="small" bold>
          {t('De_YouHave')}
        </Txt>
      )}
      {own.map((one) => (
        <Own key={augmentKey(one)} name={nameOf(one)} onDrop={() => onChange(withAugment(run, augmentKey(one)))} />
      ))}
    </Part>
  );
}
