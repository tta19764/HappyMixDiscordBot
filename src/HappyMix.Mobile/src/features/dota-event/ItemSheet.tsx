import type { ReactNode } from 'react';
import { View } from 'react-native';
import { buildWith, goesInto } from '@/features/dota-event/advice';
import { besides, counted, givesOf, into, later, recipeOf, times } from '@/features/dota-event/assembly';
import { heroes, heroOf, item, reasons, say, withBought } from '@/features/dota-event/event';
import { useServer, useText } from '../../server';
import { useColors } from '../../theme';
import { Badge, Button, Sheet, Txt } from '../../ui';
import { Gold, HeroPicture, ItemButton, ItemPicture, type Props } from './parts';

/** The window about an item: what it gives, what it is built of and what it goes into. Each step leaves a way back. */
export function ItemSheet({
  path,
  setPath,
  run,
  onChange,
}: Props & { path: string[]; setPath: (path: string[]) => void }) {
  const t = useText();
  const key = path.at(-1);
  return (
    <Sheet
      open={key !== undefined}
      close={() => setPath([])}
      title={key ? say(item(key).name, t.language) : ''}
      step={path.length}
    >
      {key && (
        <>
          {path.length > 1 && <Button onPress={() => setPath(path.slice(0, -1))}>{t('Plan_Back')}</Button>}
          <About item={key} run={run} onChange={onChange} />
        </>
      )}
    </Sheet>
  );
}

const Fact = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={{ gap: 8 }}>
    <Txt size="small" tone="muted" bold>
      {title}
    </Txt>
    {children}
  </View>
);

function About({ item: key, run, onChange }: Props & { item: string }) {
  const t = useText();
  const { format } = useServer();
  const { cost, event, parts, by, to = [] } = item(key);
  const nameOf = (one: string) => say(item(one).name, t.language);
  const gives = givesOf(key, t.language, format.number);
  const whole = into(key);
  const recipe = recipeOf(key);
  const build = buildWith(heroOf(run.hero), run);
  const wanted = build.items.some((step) => step.item === key);
  const goal = goesInto(key, build);
  const had = (run.bought[run.hero] ?? []).includes(key);
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <ItemPicture item={key} width={88} />
        <View style={{ flex: 1, alignItems: 'flex-start', gap: 6 }}>
          <Gold value={cost} />
          {event && <Badge tone="info">{t('De_Only')}</Badge>}
          {(wanted || goal) && (
            <Txt size="small" tone="mint">
              {goal ? t('De_ForBuild', nameOf(goal)) : t('De_InBuild')}
            </Txt>
          )}
        </View>
      </View>
      {reasons[key] && <Txt>{reasons[key][t.language]}</Txt>}
      {gives.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {gives.map((one) => (
            <Badge key={one}>{one}</Badge>
          ))}
        </View>
      )}
      <Button selected={had} icon={had ? 'check' : 'plus'} onPress={() => onChange(withBought(run, key))}>
        {t('De_Have')}
      </Button>
      {parts.length > 0 && (
        <Fact title={t('De_BuiltOf')}>
          {counted(parts).map(({ key: part, count }) => (
            <Line
              key={part}
              item={part}
              name={times(item(part).name, count, t.language)}
              cost={item(part).cost * count}
            />
          ))}
          {recipe > 0 && (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12 }}>
              <Txt tone="muted">{t('De_Recipe')}</Txt>
              <Gold value={recipe} />
            </View>
          )}
        </Fact>
      )}
      <Fact title={t('De_GoesInto')}>
        {whole.length === 0 && <Txt>{t('De_GoesNowhere')}</Txt>}
        {whole.map((one) => {
          const more = besides(one, key).map((part) => times(item(part.key).name, part.count, t.language));
          const further = later(one);
          return (
            <Line
              key={one}
              item={one}
              name={nameOf(one)}
              cost={item(one).cost}
              notes={[
                more.length > 0 ? t('De_Besides', more.join(', ')) : t('De_BesidesRecipe'),
                ...(further.length > 0 ? [t('De_Later', further.map(nameOf).join(', '))] : []),
              ]}
            />
          );
        })}
      </Fact>
      {by.length > 0 && (
        <Fact title={t('De_ItemWinners')}>
          {by.map(([hero, share]) => (
            <View key={hero} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <HeroPicture hero={hero} width={44} />
              <Txt size="small" style={{ flex: 1 }}>
                {heroOf(hero).name}
              </Txt>
              <Txt size="small" tone="muted">
                {format.number(share)}%
              </Txt>
            </View>
          ))}
        </Fact>
      )}
      {to.length > 0 && (
        <Fact title={t('De_ItemShop')}>
          {to.length === heroes.length ? (
            <Txt>{t('De_ItemShopAll')}</Txt>
          ) : (
            <Txt size="small">{to.map((hero) => heroOf(hero).name).join(', ')}</Txt>
          )}
        </Fact>
      )}
    </>
  );
}

/** Another item to go to, and what matters about it here. */
function Line({ item: key, name, cost, notes = [] }: { item: string; name: string; cost: number; notes?: string[] }) {
  const colors = useColors();
  return (
    <ItemButton
      item={key}
      label={notes.join('. ')}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 56,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <ItemPicture item={key} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt bold>{name}</Txt>
        {notes.map((note) => (
          <Txt key={note} size="caption" tone="muted">
            {note}
          </Txt>
        ))}
      </View>
      <Gold value={cost} />
    </ItemButton>
  );
}
