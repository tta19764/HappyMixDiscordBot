import { useEffect, useRef, useState } from 'react';
import type { BattlegroundsCard } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useDebounced } from '@/lib/useDebounced';
import { useText } from '@/lib/useText';
import { Field, inputClass, Segments } from '@/plan/parts';
import { Painting } from './BattlegroundsCard';
import {
  activeFilters,
  type CardChoice,
  type CardSort,
  cleared,
  faceOf,
  keywordHint,
  keywordName,
  keywords,
  keywordsIn,
  picked,
  rangeOf,
  rangeText,
  sorts,
  tiers,
  toggle,
  typeName,
  typesIn,
} from './battlegrounds';

export interface FilterProps {
  choice: CardChoice;
  change: (next: CardChoice) => void;
}

const chip =
  'inline-flex min-h-10 shrink-0 items-center gap-2 border border-border bg-surface text-small font-medium whitespace-nowrap transition-colors duration-120 hover:border-border-hover aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset max-md:min-h-11';

/** Names and texts in any language of the game; it searches while you type. */
export function CardSearch({ choice, change }: FilterProps) {
  const t = useText();
  const [text, setText] = useState(choice.q ?? '');
  const wanted = useDebounced(text.trim(), 200) || undefined;
  const asked = useRef(choice.q);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only typing changes the search, not the other filters.
  useEffect(() => {
    if (wanted === asked.current) return;
    asked.current = wanted;
    change({ ...choice, q: wanted });
  }, [wanted]);
  // Cleared by a button, or another address was opened.
  useEffect(() => {
    if (choice.q === asked.current) return;
    asked.current = choice.q;
    setText(choice.q ?? '');
  }, [choice.q]);
  return (
    <input
      type="search"
      value={text}
      onChange={(event) => setText(event.target.value)}
      maxLength={100}
      aria-label={t('Hs_Search')}
      placeholder={t('Hs_Search')}
      className={cn(inputClass, 'flex-1')}
    />
  );
}

export function TierFilter({ choice, change }: FilterProps) {
  const t = useText();
  const chosen = picked(choice, 'tier');
  return (
    <fieldset aria-label={t('Hs_Tier')} className="flex min-w-0 gap-1.5">
      {tiers.map((tier) => (
        <button
          key={tier}
          type="button"
          aria-label={t('Hs_TierN', tier)}
          aria-pressed={chosen.includes(String(tier))}
          onClick={() => change(toggle(choice, 'tier', String(tier)))}
          className={cn(chip, 'flex-1 justify-center gap-0.5 rounded-control md:w-14 md:flex-none')}
        >
          {tier}
          <Icon name="star" className="size-3.5 text-c-amber" />
        </button>
      ))}
    </fieldset>
  );
}

/** Minion types, each with a minion of it. */
export function TypeFilter({
  choice,
  change,
  cards,
  lobby,
}: FilterProps & {
  cards: BattlegroundsCard[];
  /** Offers to keep the cards without a type as well. */
  lobby?: boolean;
}) {
  const t = useText();
  const chosen = picked(choice, 'type');
  return (
    <div>
      <fieldset
        aria-label={t('Hs_Types')}
        className="no-scrollbar -mx-4 flex min-w-0 gap-2 overflow-x-auto px-4 py-0.5 md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
      >
        {typesIn(cards).map((type) => {
          const face = faceOf(type, cards);
          return (
            <button
              key={type}
              type="button"
              aria-pressed={chosen.includes(type)}
              onClick={() => change(toggle(choice, 'type', type))}
              className={cn(chip, 'rounded-full pr-3.5', face ? 'pl-1' : 'pl-3.5')}
            >
              {face && <Painting card={face} className="size-8 rounded-full" />}
              {typeName(type, t)}
            </button>
          );
        })}
      </fieldset>
      {lobby && chosen.length > 0 && (
        <label className="page-in mt-2 flex min-h-10 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={Boolean(choice.lobby)}
            onChange={(event) => change({ ...choice, lobby: event.target.checked || undefined })}
            className="size-4.5 shrink-0 accent-brand"
          />
          <span className="text-small">
            <span className="font-medium">{t('Hs_Lobby')}</span>
            <span className="block text-text-subtle">{t('Hs_LobbyHint')}</span>
          </span>
        </label>
      )}
    </div>
  );
}

/** What is chosen; pressing one takes it away. */
export function ActiveFilters({ choice, change }: FilterProps) {
  const t = useText();
  const active = activeFilters(choice, t);
  if (active.length === 0) return null;
  return (
    <ul aria-label={t('Hs_Active')} className="flex flex-wrap gap-2">
      {active.map(({ key, label, next }) => (
        <li key={key} className="page-in">
          <Button className="min-h-8 px-3" aria-label={t('Hs_Remove', label)} onClick={() => change(next)}>
            {label}
            <Icon name="close" className="size-4" />
          </Button>
        </li>
      ))}
      <li>
        <Button variant="quiet" className="min-h-8 px-3" onClick={() => change(cleared(choice))}>
          {t('Hs_Clear')}
        </Button>
      </li>
    </ul>
  );
}

function Range({ name, value, onChange }: { name: TextKey; value?: string; onChange: (value?: string) => void }) {
  const t = useText();
  const { from, to } = rangeOf(value);
  const read = (text: string) => (/^\d{1,3}$/.test(text) ? Number(text) : undefined);
  const input = (label: string, shown: number | undefined, send: (value?: number) => void) => (
    <input
      type="number"
      inputMode="numeric"
      min={0}
      max={999}
      value={shown ?? ''}
      onChange={(event) => send(read(event.target.value))}
      aria-label={t(label === 'from' ? 'Hs_RangeFrom' : 'Hs_RangeTo', t(name))}
      placeholder={t(label === 'from' ? 'Hs_From' : 'Hs_To')}
      className={inputClass}
    />
  );
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-small font-medium">{t(name)}</legend>
      <div className="flex gap-2">
        {input('from', from, (next) => onChange(rangeText(next, to)))}
        {input('to', to, (next) => onChange(rangeText(from, next)))}
      </div>
    </fieldset>
  );
}

/** The filters that are asked for less often. */
export function MoreFilters({
  choice,
  change,
  cards,
  found,
  close,
}: FilterProps & { cards: BattlegroundsCard[]; found: number; close: () => void }) {
  const t = useText();
  const chosen = picked(choice, 'word');
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && close()}
      title={t('Hs_Filters')}
      description={t('Hs_FiltersHint')}
      footer={
        <Button variant="primary" className="w-full" onClick={close}>
          {t.count('Hs_Show', found)}
        </Button>
      }
    >
      <div className="space-y-5">
        <fieldset className="min-w-0">
          <legend className="mb-2 text-small font-medium">{t('Hs_Keywords')}</legend>
          <div className="flex flex-wrap gap-2">
            {keywordsIn(cards).map((word) => (
              <button
                key={word}
                type="button"
                title={word in keywords ? t(keywordHint(word)) : undefined}
                aria-pressed={chosen.includes(word)}
                onClick={() => change(toggle(choice, 'word', word))}
                className={cn(chip, 'rounded-full px-3.5')}
              >
                {keywordName(word, t)}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-4">
          <Range name="Hs_Attack" value={choice.atk} onChange={(atk) => change({ ...choice, atk })} />
          <Range name="Hs_Health" value={choice.hp} onChange={(hp) => change({ ...choice, hp })} />
        </div>
        <div>
          <p className="mb-1.5 text-small font-medium">{t('Hs_Duos')}</p>
          <Segments
            fill
            label={t('Hs_Duos')}
            value={choice.duos ?? 'any'}
            onChange={(duos) => change({ ...choice, duos: duos === 'any' ? undefined : duos })}
            options={[
              { value: 'any' as const, label: t('Hs_Duos_any') },
              { value: 'only', label: t('Hs_DuosOnly') },
              { value: 'no', label: t('Hs_Duos_no') },
            ]}
          />
        </div>
        <Field label={t('Hs_Sort')}>
          <select
            value={choice.sort ?? 'tier'}
            onChange={(event) => change({ ...choice, sort: event.target.value as CardSort })}
            className={inputClass}
          >
            {(Object.keys(sorts) as CardSort[]).map((sort) => (
              <option key={sort} value={sort}>
                {t(sorts[sort])}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </Sheet>
  );
}
