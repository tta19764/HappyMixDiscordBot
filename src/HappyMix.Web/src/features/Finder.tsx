import { useRef, useState } from 'react';
import { Fold } from '@/admin/parts';
import type { Ghost, PhasmophobiaGuide } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button, IconButton } from '@/components/ui';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Check, Empty, inputClass, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { type Fit, type Mark, type Notes, noNotes, sort } from './fit';
import { GhostCard, GhostSheet } from './Ghosts';
import { difficultyNames, evidenceLook } from './names';
import { Sign } from './Signs';

/** Mark what you found and what isn't there; the ghosts that still fit stay. */
export function Finder({
  guide,
  notes,
  setNotes,
}: {
  guide: PhasmophobiaGuide;
  notes: Notes;
  setNotes: (notes: Notes) => void;
}) {
  const t = useText();
  const { format } = useServer();
  const [open, setOpen] = useState<Ghost>();
  const results = useRef<HTMLDivElement>(null);
  const change = (next: Partial<Notes>) => setNotes({ ...notes, ...next });
  const { marks, difficulty, custom, seen, crossed } = notes;
  const { contract, possible, out, useless, touched } = sort(guide, notes);
  const why = ({ reason, entry }: Fit) => {
    if (!reason) return t('Ph_Out_crossed');
    if (reason.why === 'count') return t('Ph_Out_count', contract.count);
    const what =
      reason.why === 'seen'
        ? t(`Ph_Seen_${reason.sighting}` as TextKey)
        : reason.evidence
          ? t(evidenceLook(reason.evidence).label)
          : '';
    return t(`Ph_Out_${reason.why}` as TextKey, entry.ghost.name, what);
  };
  const choices = guide.difficulties.map((item) => (item.id === 'custom' ? { ...item, evidence: custom.count } : item));
  if (!choices.some(({ id }) => id === 'custom')) choices.push({ id: 'custom', evidence: custom.count });
  const named = (id: string) => t(difficultyNames[id] ?? 'Ph_Diff_custom');
  const count = t('Ph_Possible', possible.length, guide.ghosts.length);
  return (
    <div className="page-in grid items-start gap-5 lg:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)]">
      <div className="space-y-5 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
        <Block title={`1. ${t('Ph_Difficulty')}`} className="max-md:p-3">
          <select
            aria-label={t('Ph_Difficulty')}
            value={difficulty}
            onChange={(event) => change({ difficulty: event.target.value })}
            className={cn(inputClass, 'md:hidden')}
          >
            {choices.map(({ id, evidence }) => (
              <option key={id} value={id}>
                {named(id)} ({t('Ph_EvidenceCount', format.number(evidence))})
              </option>
            ))}
          </select>
          <fieldset aria-label={t('Ph_Difficulty')} className="grid auto-rows-fr grid-cols-2 gap-2 max-md:hidden">
            {choices.map(({ id, evidence }) => (
              <button
                key={id}
                type="button"
                aria-pressed={difficulty === id}
                onClick={() => change({ difficulty: id })}
                className="min-h-14 rounded-control border border-border-strong px-3 py-2 text-left transition-colors duration-120 hover:border-border-hover aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset"
              >
                <span className="block font-medium">{named(id)}</span>
                <span className="block text-caption text-text-subtle">
                  {t('Ph_EvidenceCount', format.number(evidence))}
                </span>
              </button>
            ))}
          </fieldset>
          {difficulty === 'custom' && (
            <div className="mt-4 space-y-3">
              <Segments
                fill
                label={t('Ph_CustomCount')}
                value={String(custom.count)}
                options={['0', '1', '2', '3'].map((value) => ({ value, label: value }))}
                onChange={(value) => change({ custom: { ...custom, count: Number(value) } })}
              />
              <Check
                label={t('Ph_ForcedRule')}
                hint={t('Ph_ForcedHelp')}
                checked={custom.forced}
                onChange={(event) => change({ custom: { ...custom, forced: event.target.checked } })}
              />
            </div>
          )}
        </Block>
        <Block
          title={`2. ${t('Ph_Evidence')}`}
          className="max-md:p-3"
          aside={
            <Button
              disabled={!touched}
              onClick={() => setNotes({ ...noNotes, difficulty: notes.difficulty, custom: notes.custom })}
            >
              {t('Ph_Reset')}
            </Button>
          }
        >
          {!touched && <p className="mb-1 font-medium">{t('Ph_StartHere')}</p>}
          <p className="mb-3 text-small text-text-muted">{t('Ph_EvidenceHelp')}</p>
          <ul className="space-y-2">
            {guide.evidence.map((id) => (
              <EvidenceRow
                key={id}
                id={id}
                mark={marks[id]}
                useless={useless.includes(id)}
                set={(mark) => change({ marks: { ...marks, [id]: mark } })}
              />
            ))}
          </ul>
        </Block>
        <Fold
          title={t('Ph_Seen')}
          aside={seen.length > 0 && <Badge tone="info">{t('Ph_SeenCount', seen.length)}</Badge>}
        >
          <p className="text-small text-text-muted">{t('Ph_SeenHelp')}</p>
          <ul className="flex flex-wrap gap-2">
            {guide.sightings.map(({ id }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-pressed={seen.includes(id)}
                  onClick={() =>
                    change({ seen: seen.includes(id) ? seen.filter((item) => item !== id) : [...seen, id] })
                  }
                  className="min-h-9 rounded-control border border-border-strong px-2.5 py-1.5 text-left text-small transition-colors duration-120 hover:border-border-hover aria-pressed:border-brand aria-pressed:bg-surface-2 aria-pressed:font-medium aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset max-md:min-h-11"
                >
                  {t(`Ph_Seen_${id}` as TextKey)}
                </button>
              </li>
            ))}
          </ul>
        </Fold>
        <button
          type="button"
          onClick={() => results.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })}
          className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 flex min-h-12 w-full items-center justify-between rounded-card border border-border-strong bg-surface px-4 font-semibold shadow-float md:bottom-4 lg:hidden"
        >
          {count}
          <Icon name="chevron" />
        </button>
      </div>
      <div ref={results} className="scroll-mt-18 space-y-4 md:scroll-mt-4">
        <h2 role="status" className="text-heading font-semibold">
          3. {count}
        </h2>
        {possible.length === 0 ? (
          <Empty title={t('Ph_None')} body={t('Ph_NoneBody')} />
        ) : (
          <ul className="grid gap-3 sm:auto-rows-fr sm:grid-cols-2 2xl:grid-cols-3">
            {possible.map(({ entry: { ghost }, left }) => (
              <li key={ghost.id} className="flex min-w-0">
                <GhostCard
                  ghost={ghost}
                  evidence={left}
                  heading={
                    left.length > 0 ? t('Ph_StillToFind') : t(contract.count === 0 ? 'Ph_NothingToFind' : 'Ph_AllFound')
                  }
                  clues={1}
                  show={() => setOpen(ghost)}
                  aside={
                    <IconButton
                      label={t('Ph_CrossOut', ghost.name)}
                      title={t('Ph_CrossOutHelp')}
                      onClick={() => change({ crossed: [...crossed, ghost.id] })}
                      className="z-1 -mt-1.5 -mr-1.5 border-transparent"
                    >
                      <Icon name="close" />
                    </IconButton>
                  }
                />
              </li>
            ))}
          </ul>
        )}
        {out.length > 0 && (
          <Block title={t('Ph_RuledOut', out.length)}>
            <ul className="divide-y divide-border">
              {out.map((item) => {
                const { ghost } = item.entry;
                return (
                  <li key={ghost.id} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <span className="w-32 font-medium text-text-muted line-through">{ghost.name}</span>
                    <span className="min-w-0 flex-1 basis-48 text-small text-text-muted">{why(item)}</span>
                    {!item.reason && (
                      <Button onClick={() => change({ crossed: crossed.filter((id) => id !== ghost.id) })}>
                        {t('Ph_BringBack')}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </Block>
        )}
      </div>
      <GhostSheet ghost={open} close={() => setOpen(undefined)} />
    </div>
  );
}

function EvidenceRow({
  id,
  mark,
  useless,
  set,
}: {
  id: string;
  mark: Mark | undefined;
  useless: boolean;
  set: (mark: Mark | undefined) => void;
}) {
  const t = useText();
  const { label, icon, color } = evidenceLook(id);
  const choices = [
    ['found', 'check', 'Ph_Found', 'aria-pressed:border-mint aria-pressed:bg-mint-tint aria-pressed:text-mint'],
    ['none', 'close', 'Ph_NotThere', 'aria-pressed:border-danger aria-pressed:text-danger'],
  ] as const;
  return (
    <li
      className={cn(
        'icon-host flex min-h-13 items-center gap-3 rounded-control border border-border-strong py-1.5 pr-1.5 pl-3',
        mark === 'found' && 'border-mint',
        (mark === 'none' || useless) && 'opacity-60',
      )}
    >
      <Sign icon={icon} color={color} className="size-8" />
      <span className="min-w-0 flex-1">
        <span className={cn('block font-medium', mark === 'none' && 'line-through')}>{t(label)}</span>
        {useless && <span className="block text-caption text-text-subtle">{t('Ph_Useless')}</span>}
      </span>
      {choices.map(([value, choiceIcon, text, look]) => (
        <button
          key={value}
          type="button"
          aria-pressed={mark === value}
          aria-label={`${t(label)}: ${t(text)}`}
          title={t(text)}
          // A mark that can't be is still allowed: the game may have changed.
          onClick={() => set(mark === value ? undefined : value)}
          className={cn(
            'grid size-10 shrink-0 place-items-center rounded-control border border-border-strong text-text-muted transition-colors duration-120 hover:border-border-hover hover:text-text',
            look,
          )}
        >
          <Icon name={choiceIcon} />
        </button>
      ))}
    </li>
  );
}
