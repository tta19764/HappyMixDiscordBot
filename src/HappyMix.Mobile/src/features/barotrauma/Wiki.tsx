import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { memo, type ReactNode, useDeferredValue, useMemo, useState } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';
import type { WikiAdvice, WikiData, WikiItem, WikiJob, WikiText } from '@/api/generated';
import { sceneOf } from '@/features/barotrauma/crew';
import { planParts, planSize, type VaultPlan, vaults } from '@/features/barotrauma/vaults';
import {
  countOf,
  type EntryKind,
  type Found,
  type ItemKind,
  jobOf,
  type Key,
  keyOf,
  kinds,
  openWiki,
  type Part,
  parts,
  partWith,
  search,
  sourcesOf,
  type Wiki as WikiPages,
} from '@/features/barotrauma/wiki';
import {
  iconCredits,
  partIcons,
  pathOf,
  pictureOf,
  sheets,
  type WikiCell,
  type WikiIcon,
  type WikiPicture,
} from '@/features/barotrauma/wikiIcons';
import type { TextKey } from '@/lib/textKey';
import { Blend, Effect, Moves } from '../../looks';
import { Select } from '../../pickers';
import { visit } from '../../pictures';
import { useServer, useText } from '../../server';
import { named, useColors } from '../../theme';
import { Badge, Bar, Button, Card, Empty, Facts, Input, Loaded, Segments, Sheet, Toggle, Txt } from '../../ui';

type Show = (key: Key) => void;

/** Jobs, items, illnesses, creatures and submarines of the game, all linked to each other. */
export function Wiki() {
  const { queries } = useServer();
  const query = useQuery(queries.barotraumaWiki);
  return <Loaded query={query}>{(data) => <Pages data={data} />}</Loaded>;
}

const useWords = () => {
  const t = useText();
  return {
    t,
    say: (text: WikiText) => text[t.language],
    /** The game's words come from the server as parts of a key. */
    word: (key: string) => t(`Baro_W${key}` as TextKey),
  };
};

const files = {
  item: require('../../../../HappyMix.Web/src/features/barotrauma/items.webp'),
  creature: require('../../../../HappyMix.Web/src/features/barotrauma/creatures.webp'),
  submarine: require('../../../../HappyMix.Web/src/features/barotrauma/submarines.webp'),
};
/** Many creatures are dark, so they swim in lighter water, in both looks. */
const water = '#4b7888';
const isWide = ({ cell }: WikiPicture) => cell !== undefined && cell.sheet !== 'item';

/** Only decoration: the name is always next to it. */
const Drawing = memo(function Drawing({ icon, color, size }: { icon: WikiIcon; color: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Path d={pathOf(icon)} fill={color} />
    </Svg>
  );
});

/** Something as it is in the game: a window onto the sheet with all of its kind. */
const Shown = memo(function Shown({ cell: { sheet, column, row }, width }: { cell: WikiCell; width: number }) {
  const { columns, rows, ratio } = sheets[sheet];
  const height = width / ratio;
  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      <Image
        source={files[sheet]}
        // Every size shares the same picture in memory.
        allowDownscaling={false}
        style={{
          position: 'absolute',
          left: -column * width,
          top: -row * height,
          width: columns * width,
          height: rows * height,
        }}
      />
    </View>
  );
});

/** A creature or a submarine, as wide as there is room. */
function Wide({ cell }: { cell: WikiCell }) {
  const [width, setWidth] = useState(0);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      style={{ aspectRatio: sheets[cell.sheet].ratio, borderRadius: 8, overflow: 'hidden', backgroundColor: water }}
    >
      {width > 0 && <Shown cell={cell} width={width} />}
    </View>
  );
}

/** The large picture on the page of one thing. */
const Banner = ({ of }: { of: WikiPicture }) =>
  of.cell && isWide(of) ? <Wide cell={of.cell} /> : <Framed of={of} size={96} large />;

/** A picture on a pale field of its own color. */
function Framed({ of: { icon, tone, cell }, size, large }: { of: WikiPicture; size: number; large?: boolean }) {
  const colors = useColors();
  const color = named(colors, tone) ?? colors.text;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: large ? undefined : size * 1.45,
        height: size * 1.45,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: large ? 10 : 8,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          backgroundColor: color,
          opacity: cell ? 0.25 : 0.1,
        }}
      />
      {large && (
        <View
          style={{ position: 'absolute', right: -40, bottom: -80, opacity: 0.1, transform: [{ rotate: '-12deg' }] }}
        >
          <Drawing icon={icon} color={color} size={size * 2.6} />
        </View>
      )}
      {cell ? <Shown cell={cell} width={size * 1.25} /> : <Drawing icon={icon} color={color} size={size} />}
    </View>
  );
}

function Pages({ data }: { data: WikiData }) {
  const { t, word } = useWords();
  const colors = useColors();
  const wiki = useMemo(() => openWiki(data), [data]);
  const [find, setFind] = useState('');
  const [kind, setKind] = useState<ItemKind>('all');
  const [dlc, setDlc] = useState(false);
  const [wanted, setWanted] = useState<Part>('jobs');
  const [path, setPath] = useState<Key[]>([]);
  // Typing stays quick while the list catches up.
  const text = useDeferredValue(find);
  const found = useMemo(() => search(data, { find: text, kind, dlc }), [data, text, kind, dlc]);
  const part = partWith(found, wanted);
  const show = (key: Key) => setPath([...path, key]);
  return (
    <View style={{ gap: 16 }}>
      <Txt tone="muted">{t('Baro_WLead')}</Txt>
      {!dlc && find === '' && (
        <Card style={{ gap: 10 }}>
          <Txt bold>{t('Baro_WDlcTitle')}</Txt>
          <Txt size="small" tone="muted">
            {t('Baro_WDlcText')}
          </Txt>
          <Button onPress={() => setDlc(true)}>{t('Baro_WDlcShow')}</Button>
        </Card>
      )}
      <Input label={t('Baro_WFind')} value={find} onChangeText={setFind} returnKeyType="search" />
      <Toggle label={t('Baro_WDlcOnly')} value={dlc} onChange={setDlc} />
      <Segments
        value={part}
        onChange={setWanted}
        options={parts.map((value) => ({
          value,
          label: `${word(`Part_${value}`)} ${countOf(found, value)}`,
          icon: <Drawing icon={partIcons[value]} color={value === part ? colors.text : colors.muted} size={18} />,
        }))}
      />
      {part === 'items' && (
        <Select
          label={t('Baro_WKind')}
          value={kind}
          options={(['all', ...kinds] as const).map((value) => ({ value, label: word(`Kind_${value}`) }))}
          onChange={setKind}
        />
      )}
      {countOf(found, part) === 0 ? (
        <Empty title={t('Baro_WNone')} />
      ) : part === 'jobs' && !text.trim() ? (
        <Jobs wiki={wiki} show={show} />
      ) : part === 'ruins' ? (
        <Ruins found={found} wiki={wiki} show={show} />
      ) : (
        <List key={part + kind + dlc + text} part={part} found={found} wiki={wiki} show={show} />
      )}
      <Txt size="caption" tone="subtle">
        {`${t('Baro_WSource', data.game, data.dlc)}. ${t('Baro_WCredit')}`}
      </Txt>
      <Txt size="caption" tone="subtle">
        {`${t('Baro_WIcons', iconCredits.authors)} ${iconCredits.site}, CC BY 3.0.`}
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button kind="quiet" icon="external" onPress={() => visit(iconCredits.site)}>
          game-icons.net
        </Button>
        <Button kind="quiet" icon="external" onPress={() => visit(iconCredits.license)}>
          CC BY 3.0
        </Button>
      </View>
      <Entry wiki={wiki} path={path} setPath={setPath} />
    </View>
  );
}

function Tile({
  onPress,
  picture,
  title,
  dlc,
  children,
}: {
  onPress: () => void;
  picture: WikiPicture;
  title: string;
  dlc?: boolean;
  children?: ReactNode;
}) {
  const colors = useColors();
  const t = useText();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        gap: 5,
        padding: 13,
        minHeight: 48,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {picture.cell && isWide(picture) && <Wide cell={picture.cell} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {!isWide(picture) && <Framed of={picture} size={28} />}
        <Txt bold style={{ flex: 1 }}>
          {title}
        </Txt>
        {dlc && <Badge tone="info">{t('Baro_WDlc')}</Badge>}
      </View>
      {children}
    </Pressable>
  );
}

const pageSize = 30;

function List({ part, found, wiki, show }: { part: Part; found: Found; wiki: WikiPages; show: Show }) {
  const { t, say, word } = useWords();
  const { format } = useServer();
  const price = usePrice();
  const [most, setMost] = useState(pageSize);
  const count = countOf(found, part);
  return (
    <View style={{ gap: 10 }}>
      {part === 'jobs' &&
        found.talents.slice(0, most).map(({ id }) => <Talent key={id} id={id} wiki={wiki} show={show} place />)}
      {part === 'items' &&
        found.items.slice(0, most).map((item) => (
          <Tile
            key={item.id}
            picture={pictureOf(wiki, 'item', item.id)}
            title={say(item.name)}
            dlc={item.dlc}
            onPress={() => show(keyOf('item', item.id))}
          >
            <Txt size="small" tone="muted">
              {`${word(`Kind_${item.kind}`)} · ${price(item)}`}
            </Txt>
          </Tile>
        ))}
      {part === 'afflictions' &&
        found.afflictions.slice(0, most).map(({ id, name, text, dlc, cures }) => (
          <Tile
            key={id}
            picture={pictureOf(wiki, 'affliction', id)}
            title={say(name)}
            dlc={dlc}
            onPress={() => show(keyOf('affliction', id))}
          >
            <Txt size="small" tone="muted">
              {say(text)}
            </Txt>
            {cures.length > 0 && (
              <Txt size="small">
                {`${t('Baro_WTreat')}: ${cures
                  .slice(0, 3)
                  .flatMap((cure) => wiki.item(cure)?.name ?? [])
                  .map(say)
                  .join(', ')}`}
              </Txt>
            )}
          </Tile>
        ))}
      {part === 'creatures' &&
        found.creatures.slice(0, most).map(({ id, name, text, dlc, health, enters }) => (
          <Tile
            key={id}
            picture={pictureOf(wiki, 'creature', id)}
            title={say(name)}
            dlc={dlc}
            onPress={() => show(keyOf('creature', id))}
          >
            <Txt size="small" tone="muted">
              {say(text)}
            </Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <Txt size="small">{`${t('Baro_WHealth')} ${format.number(health)}`}</Txt>
              {enters && <Badge tone="warn">{t('Baro_WEnter')}</Badge>}
            </View>
          </Tile>
        ))}
      {part === 'submarines' &&
        found.submarines.map(({ id, name, dlc, kind, tier, price: cost, crewFrom, crewTo, advice }) => (
          <Tile
            key={id}
            picture={pictureOf(wiki, 'submarine', id)}
            title={name}
            dlc={dlc}
            onPress={() => show(keyOf('submarine', id))}
          >
            <Txt size="small" tone="muted">
              {[word(`Sub_${kind}`), kind !== 'shuttle' && t('Baro_WTier', tier), t('Baro_WPrice', format.number(cost))]
                .filter(Boolean)
                .join(' · ')}
            </Txt>
            {advice[0] && (
              <Txt size="small" tone="muted">
                {say(advice[0].text)}
              </Txt>
            )}
            <Txt size="small">{`${t('Baro_WCrew')}: ${range(crewFrom, crewTo)}`}</Txt>
          </Tile>
        ))}
      {part !== 'submarines' && count > most && (
        <Button onPress={() => setMost(most + pageSize)}>{t('Baro_WMore', count - most)}</Button>
      )}
    </View>
  );
}

const range = (from: number, to: number) => (from === to ? `${to}` : `${from}–${to}`);

function usePrice() {
  const t = useText();
  const { format } = useServer();
  return ({ price, sold }: WikiItem) =>
    sold && price !== null ? t('Baro_WPrice', format.number(price)) : t('Baro_WNotSold');
}

/** How to bring back an artifact, step by step. */
function Ruins({ found, wiki, show }: { found: Found; wiki: WikiPages; show: Show }) {
  const { t, say, word } = useWords();
  const colors = useColors();
  const violet = named(colors, 'violet') ?? colors.text;
  const signs: Record<(typeof planParts)[number], ViewStyle> = {
    button: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.text },
    terminal: { width: 12, height: 12, borderRadius: 2, backgroundColor: colors.text },
    door: { width: 16, height: 4, backgroundColor: named(colors, 'amber') },
    entrance: { width: 16, height: 4, backgroundColor: named(colors, 'mint') },
    artifact: { width: 12, height: 12, borderRadius: 2, borderWidth: 2, borderColor: violet },
  };
  return (
    <View style={{ gap: 14 }}>
      {found.ruins.map(({ id, name, items: tools, steps }) => {
        const plan = vaults[id];
        return (
          <Card key={id} style={{ gap: 14 }}>
            <Txt size="heading">{say(name)}</Txt>
            {plan && (
              <View style={{ gap: 8 }}>
                <Plan of={plan} />
                <View
                  style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 16, rowGap: 4 }}
                >
                  {planParts.map((part) => (
                    <View key={part} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View style={signs[part]} />
                      <Txt size="caption" tone="muted">
                        {word(`Plan_${part}`)}
                      </Txt>
                    </View>
                  ))}
                </View>
              </View>
            )}
            <View style={{ gap: 10 }}>
              {steps.map((step, index) => (
                <View key={step.en} style={{ flexDirection: 'row', gap: 10 }}>
                  <Txt bold tone="subtle" style={{ minWidth: 20 }}>
                    {`${index + 1}.`}
                  </Txt>
                  <Txt style={{ flex: 1 }}>{say(step)}</Txt>
                </View>
              ))}
            </View>
            {tools.length > 0 && (
              <Fact label={t('Baro_WTake')}>
                <Links kind="item" ids={tools} wiki={wiki} show={show} />
              </Fact>
            )}
          </Card>
        );
      })}
    </View>
  );
}

/** The steps under it say the same in words. */
function Plan({ of: { walls, doors, entrances, artifact, marks } }: { of: VaultPlan }) {
  const colors = useColors();
  const violet = named(colors, 'violet') ?? colors.text;
  const sky = named(colors, 'sky') ?? colors.text;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg
        viewBox={`0 0 ${planSize.width} ${planSize.height}`}
        style={{ width: '100%', aspectRatio: planSize.width / planSize.height }}
      >
        <Rect width={planSize.width} height={planSize.height} rx={36} fill={sky} fillOpacity={0.1} />
        <Path d={walls} fill="none" stroke={colors.subtle} strokeWidth={44} />
        <Path d={doors} fill="none" stroke={named(colors, 'amber') ?? colors.text} strokeWidth={26} />
        <Path d={entrances} fill="none" stroke={named(colors, 'mint') ?? colors.text} strokeWidth={26} />
        <Rect {...artifact} rx={20} fill={violet} fillOpacity={0.25} stroke={violet} strokeWidth={12} />
        {marks.map(({ x, y, label, terminal }) => {
          const size = label ? 50 : 26;
          return (
            <Rect
              key={`${x} ${y}`}
              x={x - size}
              y={y - size}
              width={size * 2}
              height={size * 2}
              rx={terminal ? 10 : size}
              fill={label ? colors.text : colors.subtle}
            />
          );
        })}
        {marks.map(
          ({ x, y, label }) =>
            label && (
              <SvgText
                key={label}
                x={x}
                y={y + 23}
                textAnchor="middle"
                fontFamily="sans-serif"
                fontSize={66}
                fontWeight="700"
                fill={colors.surface}
              >
                {label}
              </SvgText>
            ),
        )}
      </Svg>
    </View>
  );
}

function Jobs({ wiki, show }: { wiki: WikiPages; show: Show }) {
  const { word } = useWords();
  const colors = useColors();
  const [open, setOpen] = useState(wiki.jobs[0]?.id);
  const job = wiki.jobs.find(({ id }) => id === open);
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {wiki.jobs.map(({ id }) => (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityState={{ selected: id === open }}
            onPress={() => setOpen(id)}
            style={{
              flexGrow: 1,
              flexBasis: '45%',
              height: 92,
              borderRadius: 10,
              borderWidth: id === open ? 2 : 1,
              borderColor: id === open ? colors.brand : colors.border,
              backgroundColor: '#050b10',
              overflow: 'hidden',
            }}
          >
            <Moves style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
              <Effect look={sceneOf(jobOf(id))} />
            </Moves>
            <View style={{ position: 'absolute', right: 0, bottom: 0, left: 0, height: '70%', overflow: 'hidden' }}>
              <Blend down colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.5)', 'rgba(0,0,0,0.85)']} />
            </View>
            <View style={{ flex: 1, justifyContent: 'flex-end', padding: 11 }}>
              <Txt bold style={{ color: '#ffffff' }}>
                {word(`Job_${id}`)}
              </Txt>
            </View>
          </Pressable>
        ))}
      </View>
      {job && <Job key={job.id} job={job} wiki={wiki} show={show} />}
    </View>
  );
}

function Job({ job, wiki, show }: { job: WikiJob; wiki: WikiPages; show: Show }) {
  const { t, say, word } = useWords();
  const colors = useColors();
  return (
    <>
      <Card style={{ gap: 10 }}>
        <Txt bold>{t('Baro_WSkills')}</Txt>
        {job.skills.map(({ skill, from, to, main }) => (
          <View key={skill} style={{ gap: 5 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Txt size="small" bold={main}>
                {word(`Skill_${skill}`)}
              </Txt>
              <Txt size="small">{range(from, to)}</Txt>
            </View>
            <Bar value={to / 100} good={main} />
          </View>
        ))}
      </Card>
      <Card style={{ gap: 10 }}>
        <Txt bold>{t('Baro_WGear')}</Txt>
        <Links kind="item" ids={job.gear} wiki={wiki} show={show} />
      </Card>
      {job.trees.map(({ id, name, steps }) => (
        <View key={id} style={{ gap: 12 }}>
          <Txt size="heading">{say(name)}</Txt>
          {steps.map(({ pick, of }, index) => (
            <View key={of[0]} style={{ gap: 8, borderLeftWidth: 2, borderColor: colors.border, paddingLeft: 12 }}>
              <Txt size="caption" tone="subtle">
                {`${index + 1}. ${of.length > 1 ? t('Baro_WPick', pick, of.length) : ''}`}
              </Txt>
              {of.map((talent) => (
                <Talent key={talent} id={talent} wiki={wiki} show={show} />
              ))}
            </View>
          ))}
        </View>
      ))}
    </>
  );
}

function Talent({ id, wiki, show, place }: { id: string; wiki: WikiPages; show: Show; place?: boolean }) {
  const { t, say, word } = useWords();
  const talent = wiki.talent(id);
  const at = wiki.placeOf(id);
  if (!talent || !at) return null;
  const recipes = talent.recipes.flatMap((item) => wiki.item(item)?.name ?? []).map(say);
  return (
    <Tile picture={pictureOf(wiki, 'talent', id)} title={say(talent.name)} onPress={() => show(keyOf('talent', id))}>
      {place && (
        <Txt size="caption" tone="subtle">
          {`${word(`Job_${at.job.id}`)} · ${say(at.tree.name)}`}
        </Txt>
      )}
      {talent.text && (
        <Txt size="small" tone="muted">
          {say(talent.text)}
        </Txt>
      )}
      {recipes.length > 0 && <Txt size="small">{`${t('Baro_WUnlocks')}: ${recipes.join(', ')}`}</Txt>}
    </Tile>
  );
}

/** Names that lead to their own pages. */
function Links({ kind, ids, wiki, show }: { kind: EntryKind; ids: string[]; wiki: WikiPages; show: Show }) {
  const { t, say } = useWords();
  const colors = useColors();
  const [all, setAll] = useState(false);
  const shown = all ? ids : ids.slice(0, 10);
  return (
    <View style={{ flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {shown.map((id) => {
        const name = kind === 'submarine' ? undefined : wiki[kind](id)?.name;
        const picture = pictureOf(wiki, kind, id);
        const { icon, tone, cell } = picture;
        return (
          name && (
            <Button
              key={id}
              icon={
                cell ? (
                  <View style={isWide(picture) && { borderRadius: 6, overflow: 'hidden', backgroundColor: water }}>
                    <Shown cell={cell} width={isWide(picture) ? 52 : 26} />
                  </View>
                ) : (
                  <Drawing icon={icon} color={named(colors, tone) ?? colors.text} size={20} />
                )
              }
              style={{ maxWidth: '100%' }}
              onPress={() => show(keyOf(kind, id))}
            >
              {say(name)}
            </Button>
          )
        );
      })}
      {shown.length < ids.length && (
        <Button kind="quiet" onPress={() => setAll(true)}>
          {t('Baro_WMore', ids.length - shown.length)}
        </Button>
      )}
    </View>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Txt size="small" bold>
        {label}
      </Txt>
      {children}
    </View>
  );
}

/** One thing, with everything it is linked to; the way back stays. */
function Entry({ wiki, path, setPath }: { wiki: WikiPages; path: Key[]; setPath: (path: Key[]) => void }) {
  const { t, say } = useWords();
  const key = path.at(-1);
  const [kind, id] = (key?.split(':') ?? []) as [EntryKind?, string?];
  const one = kind && id ? wiki[kind](id) : undefined;
  const title = one ? (typeof one.name === 'string' ? one.name : say(one.name)) : '';
  return (
    <Sheet open={!!one} close={() => setPath([])} title={title}>
      {kind && id && one && (
        <View key={key} style={{ gap: 18 }}>
          {path.length > 1 && <Button onPress={() => setPath(path.slice(0, -1))}>{t('Plan_Back')}</Button>}
          <Banner of={pictureOf(wiki, kind, id)} />
          {'dlc' in one && one.dlc && <Badge tone="info">{t('Baro_WDlc')}</Badge>}
          <About kind={kind} id={id} wiki={wiki} show={(next) => setPath([...path, next])} />
        </View>
      )}
    </Sheet>
  );
}

function About({ kind, id, wiki, show }: { kind: EntryKind; id: string; wiki: WikiPages; show: Show }) {
  const { t, say, word } = useWords();
  const { format } = useServer();
  const price = usePrice();
  const links = (label: string, to: EntryKind, ids: string[]) =>
    ids.length > 0 && (
      <Fact label={label}>
        <Links kind={to} ids={ids} wiki={wiki} show={show} />
      </Fact>
    );
  const advice = (list: WikiAdvice[]) =>
    list.map(({ kind: heading, text }) => (
      <Fact key={heading} label={word(`Advice_${heading}`)}>
        <Txt>{say(text)}</Txt>
      </Fact>
    ));
  if (kind === 'item') {
    const item = wiki.item(id);
    if (!item) return null;
    const sources = sourcesOf(item, t);
    return (
      <>
        <Txt tone="muted">{`${word(`Kind_${item.kind}`)} · ${price(item)}`}</Txt>
        {sources.length > 0 && (
          <Fact label={t('Baro_WWhere')}>
            {sources.map(([name, lines]) => (
              <View key={name} style={{ gap: 2 }}>
                <Txt size="small" tone="muted">
                  {name}
                </Txt>
                {lines.map((line) => (
                  <Txt key={line} size="small">
                    {line}
                  </Txt>
                ))}
              </View>
            ))}
          </Fact>
        )}
        {links(t('Baro_WGrown'), 'item', item.where?.seeds.filter((seed) => seed !== id) ?? [])}
        {item.made
          .filter(({ from }) => from.length > 0)
          .map((recipe, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the ways to make it never change
            <Fact key={index} label={`${t('Baro_WMade')} · ${word(`At_${recipe.at}`)}`}>
              <Ingredients parts={recipe.from} wiki={wiki} show={show} />
              <Txt size="caption" tone="subtle">
                {[
                  t('Baro_WTime', recipe.time),
                  recipe.count > 1 && t('Baro_WCount', recipe.count),
                  ...recipe.skills.map(({ skill, level }) => `${word(`Skill_${skill}`)} ${level}`),
                  recipe.learned && t('Baro_WLearned'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Txt>
            </Fact>
          ))}
        {links(t('Baro_WTaughtBy'), 'talent', wiki.taughtBy(id))}
        {links(t('Baro_WApart'), 'item', wiki.madeFrom(id))}
        {links(t('Baro_WDrops'), 'creature', wiki.droppedBy(id))}
        {item.into.length > 0 && (
          <Fact label={t('Baro_WInto')}>
            <Ingredients parts={item.into} wiki={wiki} show={show} />
            {item.lottery && (
              <Txt size="caption" tone="subtle">
                {t('Baro_WLottery')}
              </Txt>
            )}
          </Fact>
        )}
        {links(t('Baro_WCures'), 'affliction', wiki.cures(id))}
        {links(t('Baro_WUsedIn'), 'item', wiki.usedIn(id))}
      </>
    );
  }
  if (kind === 'affliction') {
    const one = wiki.affliction(id);
    if (!one) return null;
    return (
      <>
        <Txt>{say(one.text)}</Txt>
        {one.cures.length > 0 ? (
          links(t('Baro_WTreat'), 'item', one.cures)
        ) : (
          <Txt size="small" tone="muted">
            {t('Baro_WNoCure')}
          </Txt>
        )}
        {links(t('Baro_WFrom'), 'creature', one.from)}
      </>
    );
  }
  if (kind === 'creature') {
    const one = wiki.creature(id);
    if (!one) return null;
    return (
      <>
        <Txt>{say(one.text)}</Txt>
        <Facts
          facts={[
            [t('Baro_WHealth'), format.number(one.health)],
            [t('Baro_WHull'), one.hull > 0 ? format.number(one.hull) : '—'],
            [t('Baro_WEnter'), t(one.enters ? 'Baro_WYes' : 'Baro_WNo')],
          ]}
        />
        {advice(one.advice)}
        {links(t('Baro_WBest'), 'item', one.best)}
        {links(t('Baro_WGives'), 'affliction', one.gives)}
        {links(t('Baro_WLoot'), 'item', one.loot)}
      </>
    );
  }
  if (kind === 'talent') {
    const one = wiki.talent(id);
    const place = wiki.placeOf(id);
    if (!one || !place) return null;
    return (
      <>
        <Txt tone="muted">{`${word(`Job_${place.job.id}`)} · ${say(place.tree.name)}`}</Txt>
        {one.text && <Txt>{say(one.text)}</Txt>}
        {links(t('Baro_WUnlocks'), 'item', one.recipes)}
      </>
    );
  }
  const one = wiki.submarine(id);
  if (!one) return null;
  return (
    <>
      <Facts
        facts={[
          [t('Baro_WKind'), word(`Sub_${one.kind}`)],
          ...(one.kind === 'shuttle' ? [] : [[t('Baro_WTier', '').trim(), `${one.tier}`] as [string, string]]),
          [t('Baro_WCost'), t('Baro_WPrice', format.number(one.price))],
          [t('Baro_WCrew'), range(one.crewFrom, one.crewTo)],
          [t('Baro_WSize'), t('Baro_WMeters', one.length, one.height)],
          [t('Baro_WGuns'), `${one.guns}`],
          [t('Baro_WCargo'), `${one.cargo}`],
        ]}
      />
      {advice(one.advice)}
    </>
  );
}

function Ingredients({ parts: list, wiki, show }: { parts: WikiItem['into']; wiki: WikiPages; show: Show }) {
  return (
    <View style={{ gap: 8 }}>
      {list.map(({ of, count }) => (
        <View key={of.join()} style={{ flexDirection: 'row', gap: 10 }}>
          <Txt size="small" bold style={{ minWidth: 30, paddingTop: 13, textAlign: 'right' }}>
            {`${count} ×`}
          </Txt>
          <Links kind="item" ids={of} wiki={wiki} show={show} />
        </View>
      ))}
    </View>
  );
}
