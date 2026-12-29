import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { WikiPlant } from '@/api/generated';
import {
  bandText,
  boxes,
  firstPlace,
  type Lack,
  lights,
  type Place,
  sorted,
  stripOf,
  waterEvery,
  waterings,
} from '@/features/barotrauma/garden';
import { type Found, keyOf, type Wiki as WikiPages } from '@/features/barotrauma/wiki';
import { pictureOf } from '@/features/barotrauma/wikiIcons';
import { useServer } from '../../server';
import { named, useColors } from '../../theme';
import { Badge, Card, Facts, Segments, Txt } from '../../ui';
import { Fact, Framed, Links, type Show, Steps, useWords } from './wikiParts';

interface Props {
  wiki: WikiPages;
  show: Show;
}

/** What grows on board: choose the place, see the plants; then how to look after them. */
export function Garden({ found, wiki, show }: Props & { found: Found }) {
  const { t, say, word } = useWords();
  const [place, setPlace] = useState(firstPlace);
  const { fit, others } = sorted(found.plants, place);
  const choice = <Name extends keyof Place>(name: Name, label: string, options: readonly Place[Name][]) => (
    <Fact label={label}>
      <Segments
        value={place[name]}
        options={options.map((value) => ({ value, label: word(`Gd_${value}`) }))}
        onChange={(value) => setPlace({ ...place, [name]: value })}
      />
    </Fact>
  );
  return (
    <View style={{ gap: 18 }}>
      {found.plants.length > 0 && (
        <>
          <Card style={{ gap: 14 }}>
            <View style={{ gap: 4 }}>
              <Txt size="heading">{t('Baro_WGd_Where')}</Txt>
              <Txt size="small" tone="muted">
                {t('Baro_WGd_Lead')}
              </Txt>
            </View>
            {choice('water', t('Baro_WGd_Water'), waterings)}
            {choice('light', t('Baro_WGd_Light'), lights)}
            {place.water !== 'hydroponic' && choice('box', t('Baro_WGd_Box'), boxes)}
          </Card>
          <View style={{ gap: 10 }}>
            <Txt size="heading">{`${t('Baro_WGd_Fits')} · ${fit.length}`}</Txt>
            {fit.length === 0 && <Txt tone="muted">{t('Baro_WGd_Nothing')}</Txt>}
            {fit.map((plant) => (
              <Plant key={plant.id} plant={plant} place={place} wiki={wiki} show={show} />
            ))}
            {fit.length > 0 && (
              <Txt size="caption" tone="subtle">
                {t('Baro_WGd_Note')}
              </Txt>
            )}
          </View>
          {others.length > 0 && (
            <View style={{ gap: 8 }}>
              <Txt size="heading">{`${t('Baro_WGd_Others')} · ${others.length}`}</Txt>
              {others.map(({ plant, lacks }) => (
                <Other key={plant.id} id={plant.id} lacks={lacks} wiki={wiki} show={show} />
              ))}
            </View>
          )}
        </>
      )}
      {found.garden.map(({ id, name, items, steps }) => (
        <Card key={id} style={{ gap: 14 }}>
          <Txt size="heading">{say(name)}</Txt>
          <Steps of={steps} />
          {items.length > 0 && (
            <Fact label={t('Baro_WTake')}>
              <Links kind="item" ids={items} wiki={wiki} show={show} />
            </Fact>
          )}
        </Card>
      ))}
    </View>
  );
}

function Plant({ plant, place, wiki, show }: Props & { plant: WikiPlant; place: Place }) {
  const { t, say } = useWords();
  const item = wiki.item(plant.id);
  const every = waterEvery(plant, place);
  if (!item) return null;
  return (
    <Card style={{ gap: 12 }}>
      <Pressable
        accessibilityRole="button"
        onPress={() => show(keyOf('item', plant.id))}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          minHeight: 48,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Framed of={pictureOf(wiki, 'item', plant.id)} size={32} />
        <Txt bold style={{ flex: 1 }}>
          {say(item.name)}
        </Txt>
        {item.dlc && <Badge tone="info">{t('Baro_WDlc')}</Badge>}
      </Pressable>
      <Txt size="small" tone="muted">
        {say(plant.text)}
      </Txt>
      {every !== null && <Badge tone="warn">{t('Baro_WGd_Often', every)}</Badge>}
      <Growing plant={plant} wiki={wiki} show={show} />
    </Card>
  );
}

function Other({ id, lacks, wiki, show }: Props & { id: string; lacks: Lack[] }) {
  const { say, word } = useWords();
  const colors = useColors();
  const item = wiki.item(id);
  if (!item) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => show(keyOf('item', id))}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 56,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.border,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Framed of={pictureOf(wiki, 'item', id)} size={24} />
      <View style={{ flex: 1 }}>
        <Txt size="small" bold>
          {say(item.name)}
        </Txt>
        <Txt size="caption" tone="muted">
          {lacks.map((lack) => word(`Gd_No_${lack}`)).join(', ')}
        </Txt>
      </View>
    </Pressable>
  );
}

/** What a plant needs, how fast it grows and what it gives. */
export function Growing({ plant, wiki, show }: Props & { plant: WikiPlant }) {
  const { t, word } = useWords();
  const { format } = useServer();
  const colors = useColors();
  const { water, feed, light, first, full, perHour, waterLasts, feedLasts, breathes, salt, fruits } = plant;
  const [good, bad] = fruits;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 8 }}>
        {(
          [
            ['Water', water, '%', 'sky'],
            ['Feed', feed, '%', 'amber'],
            ['Light', light, '', 'violet'],
          ] as const
        ).map(([name, band, unit, color]) => {
          const { start, width } = stripOf(band);
          return (
            <View key={name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Txt size="small" tone="subtle" style={{ width: 84 }}>
                {word(`Gd_${name}`)}
              </Txt>
              <View
                style={{ flex: 1, height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.surface2 }}
              >
                <View
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${start}%`,
                    width: `${width}%`,
                    borderRadius: 4,
                    backgroundColor: named(colors, color),
                  }}
                />
              </View>
              <Txt size="small" bold style={{ width: 70, textAlign: 'right' }}>
                {bandText(band, unit, t)}
              </Txt>
            </View>
          );
        })}
      </View>
      <Facts
        facts={[
          [t('Baro_WGd_First'), format.played(first)],
          [t('Baro_WGd_Full'), format.played(full)],
          [t('Baro_WGd_Hour'), format.number(perHour, 1)],
          // The thirsty ones stand under water all the time.
          [t('Baro_WGd_WaterLasts'), waterLasts >= 1 && format.played(waterLasts)],
          [t('Baro_WGd_FeedLasts'), format.played(feedLasts)],
          [t('Baro_WGd_Salt'), word(`Gd_Salt_${salt}`)],
          [t('Baro_WGd_Air'), breathes > 1 && `${breathes}`],
        ]}
      />
      <Fact label={t('Baro_WGd_Gives')}>
        <Links kind="item" ids={fruits.map(({ item }) => item)} wiki={wiki} show={show} />
        {good && bad && (
          <Txt size="caption" tone="muted">
            {t('Baro_WGd_Good', good.best, good.worst)}
          </Txt>
        )}
      </Fact>
    </View>
  );
}
