import { View } from 'react-native';
import {
  firstRun,
  heroOf,
  isFor,
  item,
  itemPicture,
  items,
  mostGrown,
  say,
  souvenirs,
  topLevel,
  withBought,
  withSouvenir,
} from '@/features/dota-event/event';
import { groups, rounded, type Sums, sumsOf } from '@/features/dota-event/sums';
import { cogsFor, spentOn } from '@/features/dota-event/upgrades';
import { Choice } from '../../pickers';
import { useServer, useText } from '../../server';
import { Button, Card, IconButton, Segments, Txt } from '../../ui';
import { Fold } from '../parts';
import { Chooser, Count, HeroChooser, type Option, Picture, type Props, SouvenirPicture } from './parts';

const levelsToTap = ['1', '5', '10', '15', '20', '25', '30'];
const byName = (a: Option, b: Option) => a.name.localeCompare(b.name);

/** Adds up what a hero has with the level, upgrades, items and souvenirs of the run. */
export function Mine({ run, onChange }: Props) {
  const t = useText();
  const { format } = useServer();
  const spent = spentOn(run.points);
  return (
    <>
      <Card style={{ gap: 12 }}>
        <HeroChooser run={run} onChange={onChange} />
        <Count
          label={t('De_HeroLevel', run.heroLevel)}
          value={run.heroLevel}
          least={1}
          most={topLevel}
          onChange={(heroLevel) => onChange({ ...run, heroLevel })}
        />
        <Segments
          value={String(run.heroLevel)}
          options={levelsToTap.map((level) => ({ value: level, label: level }))}
          onChange={(level) => onChange({ ...run, heroLevel: Number(level) })}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Txt size="small" bold>
              {t('De_MyUpgrades')}
            </Txt>
            <Txt tone="muted">
              {t.count('De_Points', spent)} · {t.count('De_Price', cogsFor(spent), format.number(cogsFor(spent)))}
            </Txt>
          </View>
          <Button onPress={() => onChange({ ...run, part: 'cogs' })}>{t('De_Change')}</Button>
        </View>
      </Card>
      <Bought run={run} onChange={onChange} />
      <Taken run={run} onChange={onChange} />
      <Result run={run} />
    </>
  );
}

const Thing = ({ item: key }: { item: string }) => {
  const t = useText();
  return <Picture url={itemPicture(key)} name={say(item(key).name, t.language)} width={44} height={32} />;
};

function Bought({ run, onChange }: Props) {
  const t = useText();
  const bought = run.bought[run.hero] ?? [];
  const shown = [...new Set([...heroOf(run.hero)[run.level].items.map((one) => one.item), ...bought])];
  return (
    <Card style={{ gap: 8 }}>
      <View style={{ gap: 2 }}>
        <Txt bold>{t('De_MyItems')}</Txt>
        <Txt size="small" tone="muted">
          {t('De_MyItemsLead')}
        </Txt>
      </View>
      {shown.map((key) => (
        <Choice
          key={key}
          label={say(item(key).name, t.language)}
          before={<Thing item={key} />}
          selected={bought.includes(key)}
          onPress={() => onChange(withBought(run, key))}
        />
      ))}
      <Chooser
        label={t('De_OtherItem')}
        options={Object.entries(items)
          .filter(([key]) => !shown.includes(key))
          .map(([key, { name }]) => ({ key, name: say(name, t.language), picture: <Thing item={key} /> }))
          .sort(byName)}
        onChoose={(key) => onChange(withBought(run, key))}
      />
    </Card>
  );
}

function Taken({ run, onChange }: Props) {
  const t = useText();
  const own = souvenirs.filter(({ key }) => run.souvenirs.includes(key));
  return (
    <Card style={{ gap: 12 }}>
      <Txt bold>{t('De_MySouvenirs')}</Txt>
      {own.map((one) => (
        <View key={one.key} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <SouvenirPicture souvenir={one} />
            <Txt style={{ flex: 1 }}>{say(one.name, t.language)}</Txt>
            <IconButton
              icon="close"
              label={t('De_TeamRemove', say(one.name, t.language))}
              onPress={() => onChange(withSouvenir(run, one.key))}
            />
          </View>
          {one.grows && (
            <Count
              label={t('De_Times')}
              value={run.grown[one.key] ?? 0}
              least={0}
              most={mostGrown}
              onChange={(times) => onChange({ ...run, grown: { ...run.grown, [one.key]: times } })}
            />
          )}
        </View>
      ))}
      <Chooser
        label={t('De_AddSouvenir')}
        options={souvenirs
          .filter((one) => !run.souvenirs.includes(one.key) && isFor(one, run.hero))
          .map((one) => ({
            key: one.key,
            name: say(one.name, t.language),
            picture: <SouvenirPicture souvenir={one} />,
          }))
          .sort(byName)}
        onChoose={(key) => onChange(withSouvenir(run, key))}
      />
    </Card>
  );
}

function Result({ run }: Pick<Props, 'run'>) {
  const t = useText();
  const { format } = useServer();
  const now = sumsOf(run);
  const bare = sumsOf({ ...firstRun, hero: run.hero, heroLevel: run.heroLevel });
  const silent = souvenirs.filter(({ key, adds, grows }) => run.souvenirs.includes(key) && !adds && !grows);
  const more = (key: keyof Sums) => Math.round((rounded(key, now[key]) - rounded(key, bare[key])) * 10) / 10;
  return (
    <>
      <View style={{ gap: 2 }}>
        <Txt size="heading">{t('De_Result')}</Txt>
        <Txt size="small" tone="muted">
          {t('De_ResultLead')}
        </Txt>
      </View>
      {groups.map(({ label, lines }) => (
        <Card key={label} style={{ gap: 8 }}>
          <Txt bold>{t(label)}</Txt>
          {lines.map(([key, name, unit = '']) => (
            <View key={key} style={{ flexDirection: 'row', gap: 10 }}>
              <Txt tone="muted" style={{ flex: 1 }}>
                {t(name)}
              </Txt>
              {more(key) !== 0 && (
                <Txt size="small" tone={more(key) > 0 ? 'mint' : 'warn'}>
                  {more(key) > 0 ? '+' : '−'}
                  {format.number(Math.abs(more(key)), 1)}
                </Txt>
              )}
              <Txt bold>
                {format.number(rounded(key, now[key]), 1)}
                {unit}
              </Txt>
            </View>
          ))}
        </Card>
      ))}
      {silent.length > 0 && (
        <Fold title={`${t('De_NotCounted')}: ${silent.length}`}>
          {silent.map((one) => (
            <View key={one.key}>
              <Txt bold>{say(one.name, t.language)}</Txt>
              <Txt size="small" tone="muted">
                {one.text[t.language]}
              </Txt>
            </View>
          ))}
        </Fold>
      )}
    </>
  );
}
