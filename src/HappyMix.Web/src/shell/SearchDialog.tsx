import { Dialog } from '@base-ui/react/dialog';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Command } from 'cmdk';
import { type ReactNode, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { routeOf } from '@/lib/address';
import { cn } from '@/lib/cn';
import { schemes, setTheme, shownBase } from '@/lib/theme';
import { useText } from '@/lib/useText';
import { useSchemeName } from './AccountMenu';
import { areasFor, homeHref } from './nav';
import { usePins } from './pins';
import { useServer } from './ServerContext';
import { ThemeSwatch } from './ThemeSwatch';

/** Ctrl+K: every page, my groups, members and a few actions. Pages and groups can be pinned from here. */
export default function SearchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useText();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/50 transition-opacity duration-120 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          aria-label={t('Search')}
          className="fixed inset-x-3 top-3 z-50 mx-auto max-w-xl overflow-hidden rounded-card border border-border-strong bg-surface shadow-float outline-none transition-opacity duration-120 data-ending-style:opacity-0 data-starting-style:opacity-0 md:top-[14vh]"
        >
          <Results close={() => onOpenChange(false)} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const group =
  '**:[[cmdk-group-heading]]:px-3 **:[[cmdk-group-heading]]:pt-3 **:[[cmdk-group-heading]]:pb-1 **:[[cmdk-group-heading]]:text-caption **:[[cmdk-group-heading]]:text-text-subtle';

function Results({ close }: { close: () => void }) {
  const t = useText();
  const navigate = useNavigate();
  const { server, session, queries } = useServer();
  const { isPinned, toggle } = usePins();
  const { data: groups = [] } = useQuery(queries.groups);
  const { data: people } = useQuery(queries.people);
  const schemeName = useSchemeName();
  const [text, setText] = useState('');
  const [active, setActive] = useState('');

  const go = (href: string) => {
    close();
    const route = routeOf(href);
    if (route) void navigate({ to: route.to as '/', search: route.search as never });
    else location.assign(href);
  };
  const pages = areasFor(server.id, server.administrator, session.botOwner).flatMap((area) =>
    area.pages.map((page) => ({ ...page, title: t(page.label), area: t(area.label) })),
  );
  const pinnable = new Map([
    ...pages.map((page) => [page.href, page.title] as const),
    ...groups.map((item) => [`/groups/${server.id}/${item.id}`, item.name] as const),
  ]);
  const pin = (path: string) => {
    const label = pinnable.get(path);
    if (label && path !== homeHref(server.id)) toggle({ path, label });
  };

  const item = (
    value: string,
    words: string[],
    icon: ReactNode,
    title: string,
    note?: string,
    run = () => go(value),
  ) => (
    <Command.Item
      key={value}
      value={value}
      keywords={words}
      onSelect={run}
      className="icon-host group flex min-h-10 cursor-pointer items-center gap-3 rounded-control px-3 text-small data-[selected=true]:bg-hover max-md:min-h-11"
    >
      {icon}
      <span className="flex-1 truncate">{title}</span>
      {note && <span className="text-caption text-text-subtle">{note}</span>}
      {pinnable.has(value) && value !== homeHref(server.id) && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={`${t(isPinned(value) ? 'Unpin' : 'Pin')}: ${title}`}
          title={t(isPinned(value) ? 'Unpin' : 'Pin')}
          onClick={(event) => {
            event.stopPropagation();
            pin(value);
          }}
          className={cn(
            'icon-host -mr-1.5 grid size-8 place-items-center rounded-control hover:bg-surface-2',
            isPinned(value)
              ? 'text-warn'
              : 'text-text-subtle opacity-0 group-hover:opacity-100 group-data-[selected=true]:opacity-100 max-md:opacity-100',
          )}
        >
          <Icon name="pin" className="size-4.5" />
        </button>
      )}
    </Command.Item>
  );
  const icon = (name: IconName) => <Icon name={name} className="text-text-muted" />;

  return (
    <Command
      label={t('Search')}
      loop
      value={active}
      onValueChange={setActive}
      // Values are addresses, so match the words a person sees instead.
      filter={(_, search, words = []) => score(words.join(' '), search)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.altKey) {
          event.preventDefault();
          pin(active);
        }
      }}
    >
      <div className="flex items-center gap-3 border-b border-border px-4">
        <Icon name="search" className="text-text-subtle" />
        <Command.Input
          value={text}
          onValueChange={setText}
          autoFocus
          placeholder={t('Search_Placeholder')}
          className="h-12 min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-text-subtle"
        />
        <kbd className="font-mono text-caption text-text-subtle max-md:hidden">Esc</kbd>
      </div>
      <Command.List className="max-h-[min(26rem,60dvh)] overflow-y-auto overscroll-contain p-1.5">
        <Command.Empty className="px-3 py-6 text-small text-text-muted">{t('Search_None')}</Command.Empty>
        <Command.Group heading={t('Search_Pages')} className={group}>
          {pages.map((page) =>
            item(
              page.href,
              [page.title, page.area],
              icon(page.icon),
              page.title,
              page.title === page.area ? undefined : page.area,
            ),
          )}
        </Command.Group>
        <Command.Group heading={t('Search_Actions')} className={group}>
          {item(`/events/${server.id}/new`, [t('Action_NewEvent')], icon('plus'), t('Action_NewEvent'))}
          {item(`/votes/${server.id}#votes-server-new`, [t('Action_NewVote')], icon('plus'), t('Action_NewVote'))}
          {item(`/app/servers/${server.id}/groups?new=1`, [t('Action_NewGroup')], icon('plus'), t('Action_NewGroup'))}
          {item(`${homeHref(server.id)}/help`, [t('Help'), t('Help_Commands')], icon('help'), t('Help'))}
          {item('theme', [t('Action_Theme'), t('Theme')], icon('moon'), t('Action_Theme'), undefined, () =>
            setTheme(shownBase() === 'light' ? 'dark' : 'light'),
          )}
        </Command.Group>
        {groups.length > 0 && (
          <Command.Group heading={t('Search_Groups')} className={group}>
            {groups.map((entry) => item(`/groups/${server.id}/${entry.id}`, [entry.name], icon('groups'), entry.name))}
          </Command.Group>
        )}
        {/* Long lists: only once something is typed. */}
        {text.trim().length > 1 && (
          <Command.Group heading={t('Theme')} className={group}>
            {schemes.map((scheme) =>
              item(
                `theme:${scheme.value}`,
                [schemeName(scheme), scheme.name ?? '', t('Theme')],
                <ThemeSwatch scheme={scheme} />,
                schemeName(scheme),
                undefined,
                () => setTheme(scheme.value),
              ),
            )}
          </Command.Group>
        )}
        {text.trim().length > 1 && people && (
          <Command.Group heading={t('Search_Members')} className={group}>
            {[...people.values()]
              .filter((person) => score(person.name, text) > 0)
              .slice(0, 8)
              .map((person) =>
                item(
                  `/members/${server.id}/${person.id}`,
                  [person.name],
                  <Avatar id={person.id} name={person.name} url={person.avatarUrl} className="size-6" />,
                  person.name,
                ),
              )}
          </Command.Group>
        )}
      </Command.List>
      <p className="border-t border-border px-4 py-2 text-caption text-text-subtle max-md:hidden">
        <kbd className="font-mono">Alt Enter</kbd> {t('Search_PinHint')}
      </p>
    </Command>
  );
}

/** Every typed word must start or be in a word of the entry; matches at a word's start come first. */
export function score(entry: string, search: string) {
  const text = entry.toLocaleLowerCase();
  let total = 1;
  for (const word of search.toLocaleLowerCase().split(/\s+/).filter(Boolean)) {
    const at = text.indexOf(word);
    if (at < 0) return 0;
    total *= at === 0 ? 1 : /[\s_-]/.test(text[at - 1] ?? '') ? 0.9 : 0.5;
  }
  return total;
}
