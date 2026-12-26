import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import type { BattlegroundsCard, BattlegroundsChange, BattlegroundsPage, BattlegroundsPatch } from '@/api/generated';
import {
  atOnce,
  type CardChoice,
  changeKinds,
  changeNames,
  cleared,
  differences,
  filterCount,
  find,
  kindName,
  kinds,
  kindsIn,
  runsOf,
  sortChanges,
  wordsOf,
} from '@/features/battlegrounds';
import { Select } from '../pickers';
import { visit } from '../pictures';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Button, Card, Empty, Input, Loaded, Segments, Txt } from '../ui';
import { useDebounced } from '../useDebounced';
import { CardRow, CardSheet, OfficialName, Painting, Tiles, Untranslated, Words } from './BattlegroundsCard';
import { ActiveFilters, type FilterProps, MoreFilters, TierFilter, TypeFilter } from './BattlegroundsFilters';
import { Warning } from './parts';

/** A phone shows two cards in a row, so fewer at once are enough. */
const first = atOnce / 2;

/** Hearthstone Battlegrounds: the cards there are now, and what patches changed. */
export function Battlegrounds({ tab, asked }: { tab: string | undefined; asked: CardChoice }) {
  const { queries } = useServer();
  const [cards, setCards] = useState(asked);
  const [patches, setPatches] = useState(asked);
  return (
    <Loaded query={useQuery(queries.battlegrounds)}>
      {(page) =>
        page.build === null ? (
          <Reading failed={page.failed} />
        ) : (
          <>
            <Notes page={page} />
            {tab === 'patches' ? (
              <Patches page={page} choice={patches} change={setPatches} />
            ) : (
              <Cards cards={page.cards} choice={cards} change={setCards} />
            )}
            <Source page={page} />
          </>
        )
      }
    </Loaded>
  );
}

function Reading({ failed }: { failed: boolean }) {
  const t = useText();
  const colors = useColors();
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      {!failed && <ActivityIndicator color={colors.mint} />}
      <View style={{ flex: 1, gap: 4 }}>
        <Txt bold>{t(failed ? 'Hs_Failed' : 'Hs_Reading')}</Txt>
        <Txt size="small" tone="muted">
          {t(failed ? 'Hs_FailedBody' : 'Hs_ReadingBody')}
        </Txt>
      </View>
    </Card>
  );
}

function Notes({ page }: { page: BattlegroundsPage }) {
  const t = useText();
  return (
    <>
      {page.failed && <Warning>{t('Hs_Old')}</Warning>}
      {t.language === 'uk' && <Warning>{t('Hs_NoUkrainian')}</Warning>}
    </>
  );
}

const ShowMore = ({ left, onMore }: { left: number; onMore: () => void }) => {
  const t = useText();
  return left > 0 ? <Button onPress={onMore}>{`${t('Mg_More')} (${left})`}</Button> : null;
};

function Cards({ cards, choice, change }: FilterProps & { cards: BattlegroundsCard[] }) {
  const t = useText();
  const [filtering, setFiltering] = useState(false);
  const { card: open, view, q, ...rest } = choice;
  // Typing shows at once in the box, and in the list a moment later.
  const settled = useDebounced(q, 150);
  const asked = JSON.stringify([rest, settled]);
  const [more, setMore] = useState({ asked, most: first });
  const most = more.asked === asked ? more.most : first;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `asked` is all that matters of the choice.
  const { found, counts, total } = useMemo(
    () => find(cards, { ...choice, q: settled }, t.language, t),
    [cards, asked, t],
  );
  const kind = choice.kind ?? 'minion';
  const ofKind = useMemo(() => cards.filter((card) => kind === 'all' || card.kind === kind), [cards, kind]);
  const shown = cards.find(({ id }) => id === open);
  const look = (card: BattlegroundsCard) => change({ ...choice, card: card.id });
  const count = filterCount(choice);
  return (
    <>
      <Input
        label={t('Hs_Search')}
        value={q ?? ''}
        maxLength={100}
        inputMode="search"
        returnKeyType="search"
        onChangeText={(text) => change({ ...choice, q: text || undefined })}
      />
      <Segments
        value={kind}
        onChange={(next) => change({ ...choice, kind: next })}
        options={[...kindsIn(cards), 'all' as const].map((value) => ({
          value,
          label: `${t(value === 'all' ? 'Hs_All' : kinds[value])} ${value === 'all' ? total : (counts[value] ?? 0)}`,
        }))}
      />
      {/* Heroes have neither a tier nor a type. */}
      {(kind !== 'hero' || choice.tier || choice.type) && (
        <>
          <TierFilter choice={choice} change={change} />
          <TypeFilter choice={choice} change={change} cards={cards} lobby />
        </>
      )}
      <Button icon="settings" onPress={() => setFiltering(true)}>
        {count > 0 ? `${t('Hs_Filters')} (${count})` : t('Hs_Filters')}
      </Button>
      <ActiveFilters choice={choice} change={change} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          <Txt size="small" tone="muted">
            {t.count('Hs_Found', found.length)}
          </Txt>
        </View>
        <Segments
          value={view ?? 'cards'}
          onChange={(next) => change({ ...choice, view: next === 'list' ? 'list' : undefined })}
          options={[
            { value: 'cards' as const, label: t('Hs_View_cards') },
            { value: 'list', label: t('Hs_View_list') },
          ]}
        />
      </View>
      {found.length === 0 ? (
        <>
          <Empty title={t('Hs_None')} body={t(total > 0 ? 'Hs_NoneElsewhere' : 'Hs_NoneBody')} />
          {total > 0 && (
            <Button kind="primary" onPress={() => change({ ...choice, kind: 'all' })}>
              {t.count('Hs_Show', total)}
            </Button>
          )}
          <Button onPress={() => change(cleared(choice))}>{t('Hs_Clear')}</Button>
        </>
      ) : view === 'list' ? (
        <View style={{ gap: 8 }}>
          {found.slice(0, most).map((card) => (
            <CardRow key={card.id} card={card} onOpen={() => look(card)} />
          ))}
        </View>
      ) : (
        <Tiles cards={found.slice(0, most)} onOpen={look} />
      )}
      <ShowMore left={found.length - most} onMore={() => setMore({ asked, most: most + first })} />
      {filtering && (
        <MoreFilters
          choice={choice}
          change={change}
          cards={ofKind}
          found={found.length}
          close={() => setFiltering(false)}
        />
      )}
      {shown && (
        <CardSheet card={shown} cards={cards} onOpen={look} close={() => change({ ...choice, card: undefined })} />
      )}
    </>
  );
}

/** What the last patches did to the cards. */
function Patches({ page, choice, change }: FilterProps & { page: BattlegroundsPage }) {
  const t = useText();
  const { queries, format } = useServer();
  const build = (page.patches.find((row) => row.build === choice.build) ?? page.patches[0])?.build;
  const query = useQuery({ ...queries.battlegroundsPatch(build ?? 0), enabled: build !== undefined });
  if (build === undefined) return <Empty title={t('Hs_NoPatches')} body={t('Hs_NoPatchesBody')} />;
  return (
    <>
      <View style={{ flexDirection: 'row' }}>
        <Select
          label={t('Hs_Patch')}
          value={String(build)}
          onChange={(next) => change({ ...choice, build: Number(next), change: undefined })}
          options={page.patches.map((row) => ({
            value: String(row.build),
            label: t('Hs_PatchFrom', format.date(row.at)),
            hint: t('Hs_Build', row.build),
          }))}
        />
      </View>
      <Input
        label={t('Hs_Search')}
        value={choice.q ?? ''}
        maxLength={100}
        inputMode="search"
        returnKeyType="search"
        onChangeText={(text) => change({ ...choice, q: text || undefined })}
      />
      <Loaded query={query}>
        {(patch) => <Changes key={patch.build} patch={patch} cards={page.cards} choice={choice} change={change} />}
      </Loaded>
    </>
  );
}

function Changes({
  patch,
  cards,
  choice,
  change,
}: FilterProps & { patch: BattlegroundsPatch; cards: BattlegroundsCard[] }) {
  const t = useText();
  const [most, setMost] = useState(first);
  const { sorted, open } = sortChanges(patch.changes, choice, t);
  const all = patch.changes.flatMap(({ before, after }) => after ?? before ?? []);
  const shown = all.find(({ id }) => id === choice.card) ?? cards.find(({ id }) => id === choice.card);
  const look = (card: BattlegroundsCard) => change({ ...choice, card: card.id });
  const list = sorted[open];
  return (
    <>
      <TypeFilter choice={choice} change={change} cards={all} />
      <Segments
        value={open}
        onChange={(kind) => {
          setMost(first);
          change({ ...choice, change: kind });
        }}
        options={changeKinds.map((kind) => ({
          value: kind,
          label: `${t(changeNames[kind])} ${sorted[kind].length}`,
        }))}
      />
      {list.length === 0 ? (
        <Empty title={t('Hs_None')} body={choice.q || choice.type ? t('Hs_NoneBody') : undefined} />
      ) : open === 'changed' ? (
        list.slice(0, most).map((item) => <Changed key={item.after?.id} change={item} onOpen={look} />)
      ) : (
        <Tiles cards={list.slice(0, most).flatMap(({ before, after }) => after ?? before ?? [])} onOpen={look} />
      )}
      <ShowMore left={list.length - most} onMore={() => setMost(most + first)} />
      {shown && (
        <CardSheet card={shown} cards={cards} onOpen={look} close={() => change({ ...choice, card: undefined })} />
      )}
    </>
  );
}

/** A card before and after the patch, side by side, with what is different marked. */
function Changed({
  change: { before, after },
  onOpen,
}: {
  change: BattlegroundsChange;
  onOpen: (card: BattlegroundsCard) => void;
}) {
  const t = useText();
  const colors = useColors();
  if (!before || !after) return null;
  const { rows, texts, text, untranslated } = differences(before, after, t.language, t);
  const side = (which: 'before' | 'after'): ReactNode => (
    <View style={{ flex: 1, gap: 6 }}>
      <Txt size="caption" tone="subtle">
        {t(which === 'before' ? 'Hs_Before' : 'Hs_After')}
      </Txt>
      {rows.map((row) => (
        <Txt key={row.label} size="small">
          <Txt size="small" tone="subtle">
            {row.label}:{' '}
          </Txt>
          <Words runs={[{ text: row[which], bold: true, italic: false, changed: true }]} mark={which} />
        </Txt>
      ))}
      {texts && (
        <Txt size="small">
          <Words runs={texts[which === 'before' ? 0 : 1]} mark={which} />
        </Txt>
      )}
    </View>
  );
  return (
    <Card style={{ gap: 12 }}>
      <Pressable
        accessibilityRole="button"
        onPress={() => onOpen(after)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
      >
        <Painting card={after} width={48} />
        <View style={{ flex: 1 }}>
          <Txt bold>{wordsOf(after, t.language).name}</Txt>
          <OfficialName card={after} />
          <Txt size="caption" tone="subtle">
            {kindName(after, t)}
          </Txt>
          {untranslated && <Untranslated />}
        </View>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 12, borderTopWidth: 1, borderColor: colors.border, paddingTop: 12 }}>
        {side('before')}
        <View style={{ width: 1, backgroundColor: colors.border }} />
        {side('after')}
      </View>
      {!texts && text !== '' && (
        <Txt size="small" tone="muted">
          <Words runs={runsOf(text)} />
        </Txt>
      )}
    </Card>
  );
}

/** Where the cards are from, how fresh they are and what they can't say. */
function Source({ page }: { page: BattlegroundsPage }) {
  const t = useText();
  const { format } = useServer();
  return (
    <View style={{ gap: 8 }}>
      <Txt size="small" tone="subtle">
        {[
          page.at && t('Hs_From_Build', format.date(page.at)),
          page.checkedAt && t('Hs_Checked', format.moment(page.checkedAt)),
          t('Hs_Late'),
          t('Hs_Credit'),
        ]
          .filter(Boolean)
          .join(' ')}
      </Txt>
      <Button icon="external" onPress={() => visit('https://hearthstonejson.com/')}>
        hearthstonejson.com
      </Button>
      <Button icon="external" onPress={() => visit('https://hearthstone.blizzard.com/battlegrounds')}>
        hearthstone.blizzard.com
      </Button>
    </View>
  );
}
