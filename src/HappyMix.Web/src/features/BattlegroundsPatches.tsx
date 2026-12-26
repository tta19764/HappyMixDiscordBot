import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { BattlegroundsCard, BattlegroundsChange, BattlegroundsPage, BattlegroundsPatch } from '@/api/generated';
import { Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty, Field, inputClass, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { CardSheet, CardTile, OfficialName, Painting, Untranslated, Words } from './BattlegroundsCard';
import { CardSearch, type FilterProps, TypeFilter } from './BattlegroundsFilters';
import {
  atOnce,
  changeKinds,
  changeNames,
  differences,
  kindName,
  langOf,
  runsOf,
  sortChanges,
  wordsOf,
} from './battlegrounds';

/** What the last patches did to the cards. */
export function Patches({ page, choice, change }: FilterProps & { page: BattlegroundsPage }) {
  const t = useText();
  const { queries, format } = useServer();
  const build = (page.patches.find((row) => row.build === choice.build) ?? page.patches[0])?.build;
  const query = useQuery({ ...queries.battlegroundsPatch(build ?? 0), enabled: build !== undefined });
  if (build === undefined) return <Empty title={t('Hs_NoPatches')} body={t('Hs_NoPatchesBody')} />;
  return (
    <div className="space-y-4">
      <div className="grid items-end gap-3 md:grid-cols-[18rem_minmax(0,1fr)]">
        <Field label={t('Hs_Patch')}>
          <select
            value={build}
            onChange={(event) => change({ ...choice, build: Number(event.target.value), change: undefined })}
            className={inputClass}
          >
            {page.patches.map((row) => (
              <option key={row.build} value={row.build}>
                {t('Hs_PatchFrom', format.date(row.at))} · {row.build}
              </option>
            ))}
          </select>
        </Field>
        <CardSearch choice={choice} change={change} />
      </div>
      <Loaded query={query} skeleton="h-120">
        {(patch) => <Changes key={patch.build} patch={patch} cards={page.cards} choice={choice} change={change} />}
      </Loaded>
    </div>
  );
}

function Changes({
  patch,
  cards,
  choice,
  change,
}: FilterProps & { patch: BattlegroundsPatch; cards: BattlegroundsCard[] }) {
  const t = useText();
  const { format } = useServer();
  const [most, setMost] = useState(atOnce);
  const { sorted, open } = sortChanges(patch.changes, choice, t);
  const all = patch.changes.flatMap(({ before, after }) => after ?? before ?? []);
  const shown = all.find(({ id }) => id === choice.card) ?? cards.find(({ id }) => id === choice.card);
  const look = (card: BattlegroundsCard) => change({ ...choice, card: card.id });
  const list = sorted[open];
  return (
    <>
      <TypeFilter choice={choice} change={change} cards={all} />
      <Segments
        fill
        label={t('Hs_Patch')}
        value={open}
        onChange={(kind) => {
          setMost(atOnce);
          change({ ...choice, change: kind });
        }}
        options={changeKinds.map((kind) => ({
          value: kind,
          label: (
            <>
              {t(changeNames[kind])}
              <span className="text-text-subtle">{format.number(sorted[kind].length)}</span>
            </>
          ),
        }))}
        className="md:w-auto"
      />
      {list.length === 0 ? (
        <Empty title={t('Hs_None')} body={choice.q || choice.type ? t('Hs_NoneBody') : undefined} />
      ) : open === 'changed' ? (
        <ul key={open} className="page-in grid gap-3 lg:grid-cols-2">
          {list.slice(0, most).map((item) => (
            <li key={item.after?.id} className="flex min-w-0">
              <Changed change={item} onOpen={look} />
            </li>
          ))}
        </ul>
      ) : (
        <ul key={open} className="page-in grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
          {list.slice(0, most).map((item) => {
            const card = item.after ?? item.before;
            return (
              card && (
                <li key={card.id} className="flex min-w-0">
                  <CardTile card={card} onOpen={() => look(card)} />
                </li>
              )
            );
          })}
        </ul>
      )}
      <ShowMore left={list.length - most} onMore={() => setMost(most + atOnce)} />
      {shown && (
        <CardSheet card={shown} cards={cards} onOpen={look} close={() => change({ ...choice, card: undefined })} />
      )}
    </>
  );
}

export function ShowMore({ left, onMore }: { left: number; onMore: () => void }) {
  const t = useText();
  const { format } = useServer();
  return left > 0 ? (
    <Button className="w-full" onClick={onMore}>
      {t('Mg_More')}
      <span className="font-normal text-text-subtle">{format.number(left)}</span>
    </Button>
  ) : null;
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
  if (!before || !after) return null;
  const { rows, texts, text, lang, untranslated } = differences(before, after, t.language, t);
  const side = (which: 'before' | 'after') => (
    <div className={cn('min-w-0 space-y-2 p-3', which === 'after' && 'border-l border-border')}>
      <h4 className="text-caption font-medium text-text-subtle">{t(which === 'before' ? 'Hs_Before' : 'Hs_After')}</h4>
      {rows.map((row) => (
        <p key={row.label} className="text-small wrap-anywhere">
          <span className="text-text-subtle">{row.label}: </span>
          <Words runs={[{ text: row[which], bold: true, italic: false, changed: true }]} mark={which} />
        </p>
      ))}
      {texts && (
        <p lang={lang} className="text-small wrap-anywhere">
          <Words runs={texts[which === 'before' ? 0 : 1]} mark={which} />
        </p>
      )}
    </div>
  );
  return (
    <Card className="flex w-full min-w-0 flex-col overflow-hidden">
      <button
        type="button"
        onClick={() => onOpen(after)}
        className="flex items-center gap-3 p-3 text-left transition-colors duration-120 hover:bg-hover"
      >
        <Painting card={after} className="size-12" />
        <span className="min-w-0">
          <span lang={langOf(after, t.language)} className="block font-semibold wrap-anywhere">
            {wordsOf(after, t.language).name}
          </span>
          <OfficialName card={after} />
          <span className="block text-caption text-text-subtle">{kindName(after, t)}</span>
          {untranslated && <Untranslated />}
        </span>
      </button>
      <div className="grid flex-1 grid-cols-2 border-t border-border">
        {side('before')}
        {side('after')}
      </div>
      {!texts && text && (
        <p lang={lang} className="border-t border-border p-3 text-small text-text-muted">
          <Words runs={runsOf(text)} />
        </p>
      )}
    </Card>
  );
}
