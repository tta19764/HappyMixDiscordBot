import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import type { ServerEmoji } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button, IconButton } from '@/components/ui';
import { Emoji } from '@/home/SoundpadBlock';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { inputClass } from '@/plan/parts';

/** The chosen emoji and, once opened, all of them by kind with a search. */
export function EmojiPicker({
  value,
  onChange,
  own,
}: {
  value: string;
  onChange: (emoji: string) => void;
  own: ServerEmoji[];
}) {
  const t = useText();
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <fieldset>
      <legend className="mb-1.5 text-small font-medium">{t('Snd_Emoji')}</legend>
      <div className="flex items-center gap-2">
        <Button
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="min-w-0 flex-1 justify-start"
        >
          {value ? <Emoji text={value} /> : <Icon name="plus" />}
          <span className="truncate">{t('Snd_EmojiPick')}</span>
          <Icon name="chevron" className={cn('ml-auto transition-transform duration-180', open && 'rotate-180')} />
        </Button>
        {value && (
          <IconButton label={t('Snd_EmojiClear')} onClick={() => onChange('')}>
            <Icon name="close" />
          </IconButton>
        )}
      </div>
      <p className="mt-1 text-caption text-text-subtle">{t('Snd_EmojiHint')}</p>
      <div id={id}>
        {open && (
          <EmojiList
            value={value}
            own={own}
            pick={(emoji) => {
              onChange(emoji);
              setOpen(false);
            }}
          />
        )}
      </div>
    </fieldset>
  );
}

function EmojiList({ value, own, pick }: { value: string; own: ServerEmoji[]; pick: (emoji: string) => void }) {
  const t = useText();
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('popular');
  // The list is big, so it loads the first time someone looks for an emoji.
  const { data: emoji } = useQuery({ queryKey: ['emoji'], queryFn: () => import('./emoji'), staleTime: Infinity });
  if (!emoji) return <div className="mt-2 h-80 animate-pulse rounded-card bg-sunken" />;
  const groups = emoji.emojiGroups(own);
  const typed = search.trim();
  const pasted = emoji.pastedEmoji(typed);
  const shown = pasted ? [] : typed ? emoji.findEmoji(own, typed) : (groups[group] ?? []);
  return (
    <div className="page-in mt-2 rounded-card border border-border bg-sunken p-2">
      <input
        type="search"
        // biome-ignore lint/a11y/noAutofocus: opened by the person to look for an emoji
        autoFocus
        value={search}
        aria-label={t('Snd_EmojiSearch')}
        placeholder={t('Snd_EmojiSearch')}
        onChange={(event) => setSearch(event.target.value)}
        onKeyDown={(event) => {
          // Enter takes the first one instead of saving the sound.
          if (event.key !== 'Enter') return;
          event.preventDefault();
          const first = pasted ?? (typed ? shown[0]?.text : undefined);
          if (first) pick(first);
        }}
        className={inputClass}
      />
      {!typed && (
        // The hidden legend is the first child: an even last one is alone in its row.
        <fieldset className="mt-2 grid grid-cols-2 gap-1.5">
          <legend className="sr-only">{t('Snd_EmojiGroups')}</legend>
          {Object.entries(groups).map(([name, [first]]) => (
            <button
              key={name}
              type="button"
              aria-pressed={group === name}
              onClick={() => setGroup(name)}
              className={cn(
                'flex min-h-9 cursor-pointer items-center gap-2 rounded-control border border-border bg-surface px-2 py-1 text-left text-small text-text-muted transition-colors duration-120 last:even:col-span-2 hover:border-border-hover hover:bg-hover hover:text-text max-md:min-h-11',
                group === name && 'border-brand bg-hover font-medium text-text',
              )}
            >
              {first && <Emoji text={first.text} />}
              {t(`Snd_Emoji_${name}` as 'Snd_Emoji_popular')}
            </button>
          ))}
        </fieldset>
      )}
      {pasted ? (
        <Button className="mt-2 w-full" onClick={() => pick(pasted)}>
          <Emoji text={pasted} />
          {t('Snd_EmojiUse', pasted)}
        </Button>
      ) : shown.length === 0 ? (
        <p role="status" className="px-1 py-6 text-center text-small text-text-muted">
          {t('Snd_EmojiNothing')}
        </p>
      ) : (
        <ul className="mt-2 grid max-h-60 grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] overflow-y-auto overscroll-contain">
          {shown.map(({ text, name }) => (
            <li key={text}>
              <button
                type="button"
                title={name}
                aria-label={name}
                aria-pressed={text === value}
                onClick={() => pick(text)}
                className={cn(
                  'flex h-10 w-full cursor-pointer items-center justify-center rounded-control transition-[background-color,scale] duration-120 hover:scale-115 hover:bg-hover',
                  text === value && 'bg-hover outline-2 outline-brand -outline-offset-2',
                )}
              >
                <Emoji text={text} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
