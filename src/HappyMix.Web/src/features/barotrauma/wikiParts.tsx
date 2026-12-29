import { type ReactNode, useState } from 'react';
import type { WikiText } from '@/api/generated';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import creatures from './creatures.webp?url';
import items from './items.webp?url';
import submarines from './submarines.webp?url';
import { type EntryKind, type Key, keyOf, type Wiki } from './wiki';
import { pathOf, pictureOf, sheets, type WikiIcon, type WikiPicture, type WikiTone } from './wikiIcons';

export const useWords = () => {
  const t = useText();
  return {
    t,
    say: (text: WikiText) => text[t.language],
    /** The game's words come from the server as parts of a key. */
    word: (key: string) => t(`Baro_W${key}` as TextKey),
  };
};

export const inks: Record<WikiTone, string> = {
  mint: 'text-c-mint',
  coral: 'text-c-coral',
  slate: 'text-c-slate',
  sky: 'text-c-sky',
  amber: 'text-c-amber',
  violet: 'text-c-violet',
  pink: 'text-c-pink',
};

/** Only decoration: the name is always next to it. */
export const Drawing = ({ icon, className }: { icon: WikiIcon; className?: string }) => (
  <svg viewBox="0 0 512 512" aria-hidden="true" className={cn('shrink-0 fill-current', className)}>
    <path d={pathOf(icon)} />
  </svg>
);

/** Loaded when the first picture of theirs is shown. */
const files = { item: items, creature: creatures, submarine: submarines };
/** Many creatures are dark, so they swim in lighter water, in both looks. */
export const water = 'bg-linear-to-b from-[#6b98a6] to-[#2f5a6b]';
export const isWide = ({ cell }: WikiPicture) => cell !== undefined && cell.sheet !== 'item';

/** Items, creatures and submarines as they are in the game, anything else drawn in its color. */
export function Picture({ of: { icon, tone, cell }, className }: { of: WikiPicture; className?: string }) {
  if (!cell) return <Drawing icon={icon} className={cn(inks[tone], className)} />;
  const { columns, rows, ratio } = sheets[cell.sheet];
  return (
    <span
      aria-hidden="true"
      data-game-picture={cell.sheet}
      className={cn('block shrink-0', className)}
      style={{
        aspectRatio: ratio,
        backgroundImage: `url("${files[cell.sheet]}")`,
        backgroundSize: `${columns * 100}% ${rows * 100}%`,
        backgroundPosition: `${(cell.column / (columns - 1)) * 100}% ${(cell.row / (rows - 1)) * 100}%`,
      }}
    />
  );
}

/** Names that lead to their own pages. */
export function Links({
  kind,
  ids,
  wiki,
  show,
}: {
  kind: EntryKind;
  ids: string[];
  wiki: Wiki;
  show: (key: Key) => void;
}) {
  const { say } = useWords();
  const [all, setAll] = useState(false);
  const { t } = useWords();
  const shown = all ? ids : ids.slice(0, 14);
  return (
    <ul className="flex flex-wrap gap-2">
      {shown.map((id) => {
        const name = kind === 'submarine' ? undefined : wiki[kind](id)?.name;
        const picture = pictureOf(wiki, kind, id);
        return (
          name && (
            <li key={id}>
              <button
                type="button"
                onClick={() => show(keyOf(kind, id))}
                className="flex min-h-9 items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-1 text-left text-small hover:border-border-hover hover:bg-hover max-md:min-h-11"
              >
                {isWide(picture) ? (
                  <span className={cn('-ml-1 overflow-hidden rounded-control', water)}>
                    <Picture of={picture} className="h-7" />
                  </span>
                ) : (
                  <Picture of={picture} className={picture.cell ? 'size-6' : 'size-5'} />
                )}
                {say(name)}
              </button>
            </li>
          )
        );
      })}
      {shown.length < ids.length && (
        <li>
          <button
            type="button"
            onClick={() => setAll(true)}
            className="min-h-9 px-1 text-small underline underline-offset-2 max-md:min-h-11"
          >
            {t('Baro_WMore', ids.length - shown.length)}
          </button>
        </li>
      )}
    </ul>
  );
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <h3 className="text-small font-semibold">{label}</h3>
      {children}
    </div>
  );
}

export const Numbers = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-small">
    {rows.map(([label, value]) => (
      <div key={label} className="contents">
        <dt className="text-text-muted">{label}</dt>
        <dd className="font-medium">{value}</dd>
      </div>
    ))}
  </dl>
);

/** What to do, in order. */
export function Steps({ of }: { of: WikiText[] }) {
  const { say } = useWords();
  return (
    <ol className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-text-subtle">
      {of.map((step) => (
        <li key={step.en} className="pl-1">
          {say(step)}
        </li>
      ))}
    </ol>
  );
}
