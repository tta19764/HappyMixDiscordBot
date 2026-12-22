import { useState } from 'react';
import type { Ghost, PhasmophobiaGuide } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button, Card, IconButton } from '@/components/ui';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { Check, Empty, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Evidence, evidenceLook } from './Evidence';
import { type Fit, impossible, judge, type Mark, type Marks } from './fit';
import { GhostSheet } from './Ghosts';

export const difficultyNames: Record<string, TextKey> = {
  amateur: 'Ph_Diff_amateur',
  intermediate: 'Ph_Diff_intermediate',
  professional: 'Ph_Diff_professional',
  nightmare: 'Ph_Diff_nightmare',
  insanity: 'Ph_Diff_insanity',
  custom: 'Ph_Diff_custom',
};
const custom = 'custom';

/** Mark what you found and what isn't there; the ghosts that still fit stay. */
export function Finder({ guide }: { guide: PhasmophobiaGuide }) {
  const t = useText();
  const { format } = useServer();
  const [marks, setMarks] = useState<Marks>({});
  const [difficulty, setDifficulty] = useState('professional');
  const [count, setCount] = useState(3);
  const [forced, setForced] = useState(true);
  const [crossed, setCrossed] = useState<string[]>([]);
  const [open, setOpen] = useState<Ghost>();
  const preset = guide.difficulties.find(({ id }) => id === difficulty);
  const contract = preset && difficulty !== custom ? { count: preset.evidence, forced: true } : { count, forced };
  const fits = guide.ghosts.map((entry) => judge(entry, marks, contract));
  const possible = fits
    .filter((item) => item.possible && !crossed.includes(item.entry.ghost.id))
    .toSorted((one, other) => one.left.length - other.left.length);
  const out = fits.filter((item) => !item.possible || crossed.includes(item.entry.ghost.id));
  const useless = impossible(guide.ghosts, guide.evidence, marks, contract);
  const touched = Object.values(marks).some(Boolean) || crossed.length > 0;
  const why = ({ reason, entry }: Fit) => {
    if (!reason) return t('Ph_Out_crossed');
    const evidence = reason.evidence ? t(evidenceLook(reason.evidence).label) : '';
    if (reason.why === 'count') return t('Ph_Out_count', contract.count);
    return t(`Ph_Out_${reason.why}` as TextKey, entry.ghost.name, evidence);
  };
  return (
    <div className="page-in grid items-start gap-5 lg:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)]">
      <div className="space-y-5 lg:sticky lg:top-4">
        <Block title={t('Ph_Difficulty')}>
          <fieldset aria-label={t('Ph_Difficulty')} className="grid auto-rows-fr grid-cols-2 gap-2">
            {[...guide.difficulties.filter(({ id }) => id !== custom), { id: custom, evidence: count }].map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={difficulty === item.id}
                onClick={() => setDifficulty(item.id)}
                className="min-h-14 rounded-control border border-border-strong px-3 py-2 text-left transition-colors duration-120 hover:border-border-hover aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset"
              >
                <span className="block font-medium">{t(difficultyNames[item.id] ?? 'Ph_Diff_custom')}</span>
                <span className="block text-caption text-text-subtle">
                  {t('Ph_EvidenceCount', format.number(item.evidence))}
                </span>
              </button>
            ))}
          </fieldset>
          {difficulty === custom && (
            <div className="mt-4 space-y-3">
              <Segments
                fill
                label={t('Ph_CustomCount')}
                value={String(count)}
                options={['0', '1', '2', '3'].map((value) => ({ value, label: value }))}
                onChange={(value) => setCount(Number(value))}
              />
              <Check
                label={t('Ph_ForcedRule')}
                hint={t('Ph_ForcedHelp')}
                checked={forced}
                onChange={(event) => setForced(event.target.checked)}
              />
            </div>
          )}
        </Block>
        <Block
          title={t('Ph_Evidence')}
          aside={
            <Button
              disabled={!touched}
              onClick={() => {
                setMarks({});
                setCrossed([]);
              }}
            >
              {t('Ph_Reset')}
            </Button>
          }
        >
          <p className="mb-3 text-small text-text-muted">{t('Ph_EvidenceHelp')}</p>
          <ul className="space-y-2">
            {guide.evidence.map((id) => (
              <EvidenceRow
                key={id}
                id={id}
                mark={marks[id]}
                useless={useless.includes(id)}
                set={(mark) => setMarks({ ...marks, [id]: mark })}
              />
            ))}
          </ul>
        </Block>
      </div>
      <div className="space-y-5">
        <h2 role="status" className="text-heading font-semibold">
          {t('Ph_Possible', possible.length, guide.ghosts.length)}
        </h2>
        {possible.length === 0 ? (
          <Empty title={t('Ph_None')} body={t('Ph_NoneBody')} />
        ) : (
          <ul className="grid auto-rows-fr gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {possible.map(({ entry: { ghost }, left }) => (
              <li key={ghost.id} className="flex min-w-0">
                <Card className="flex w-full min-w-0 flex-col gap-3 p-3.5">
                  <div className="flex items-center gap-2">
                    <h3 className="min-w-0 flex-1 truncate font-semibold">{ghost.name}</h3>
                    <IconButton
                      label={t('Ph_CrossOut', ghost.name)}
                      title={t('Ph_CrossOutHelp')}
                      onClick={() => setCrossed([...crossed, ghost.id])}
                    >
                      <Icon name="close" />
                    </IconButton>
                  </div>
                  {left.length > 0 ? (
                    <div>
                      <p className="mb-1.5 text-caption text-text-subtle">{t('Ph_StillToFind')}</p>
                      <ul className="space-y-1">
                        {left.map((id) => (
                          <li key={id}>
                            <Evidence id={id} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-small text-text-muted">
                      {t(contract.count === 0 ? 'Ph_NothingToFind' : 'Ph_AllFound')}
                    </p>
                  )}
                  {ghost.clues[0] && <p className="text-small text-text-muted">{ghost.clues[0]}</p>}
                  <Button
                    className="mt-auto w-full"
                    onClick={() => setOpen(ghost)}
                    aria-label={`${t('Ph_Details')}: ${ghost.name}`}
                  >
                    {t('Ph_Details')}
                  </Button>
                </Card>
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
                      <Button onClick={() => setCrossed(crossed.filter((id) => id !== ghost.id))}>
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
      <Icon name={icon} className={color} />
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
