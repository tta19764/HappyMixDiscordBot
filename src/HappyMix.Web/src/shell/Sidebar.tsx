import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { GroupTile, groupHref } from '@/groups/tile';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { PersonButton } from '@/people/PersonCard';
import { AccountMenu } from './AccountMenu';
import { NavLink, useIsOpen } from './NavLink';
import { NoticeBell } from './NoticeBell';
import { type Area, type AreaKey, areasFor, homeHref, type Page } from './nav';
import { usePins } from './pins';
import { useServer } from './ServerContext';
import { ServerSwitcher } from './ServerSwitcher';
import { useCounts } from './useCounts';

const row =
  'icon-host flex min-h-10 w-full items-center gap-3 rounded-control px-3 text-body font-medium text-side-muted transition-colors duration-120 hover:bg-side-hover hover:text-side-ink';

/** The menu on wide screens. */
export function Sidebar({ onSearch }: { onSearch: () => void }) {
  const t = useText();
  const { server, session, person } = useServer();
  const { pins, toggle } = usePins();
  const { coins } = useCounts();
  const all = areasFor(server.id, server.administrator, session.botOwner);
  const me = person(session.userId);
  return (
    <nav
      aria-label={t('Menu')}
      className="sticky top-0 flex h-dvh w-60 shrink-0 flex-col bg-side p-4 text-side-ink max-md:hidden"
    >
      <div className="flex shrink-0 items-center gap-1">
        <div className="min-w-0 flex-1">
          <ServerSwitcher />
        </div>
        <NoticeBell
          align="start"
          className="shrink-0 border-transparent text-side-muted hover:border-transparent hover:bg-side-hover hover:text-side-ink"
        />
      </div>
      <button
        type="button"
        onClick={onSearch}
        aria-keyshortcuts="Control+K Meta+K"
        className="icon-host my-3 flex min-h-9.5 shrink-0 items-center gap-2.5 rounded-control border border-side-line px-3 text-small text-side-muted transition-colors duration-120 hover:bg-side-hover hover:text-side-ink"
      >
        <Icon name="search" />
        <span className="flex-1 text-left">{t('Search')}</span>
        <kbd className="font-mono text-caption">Ctrl K</kbd>
      </button>
      {/* Only the pages scroll, so the account stays at the bottom of the screen however many there are. */}
      <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-4 pb-3">
        <ul className="space-y-1">
          {all
            .filter((area) => area.key !== 'admin')
            .map((area) => (
              <li key={area.key}>
                <AreaRow area={area} />
              </li>
            ))}
        </ul>
        {pins.length > 0 && (
          <>
            <h2 className="px-3 pt-5 pb-1 text-caption font-medium text-side-muted">{t('Pinned')}</h2>
            <ul className="space-y-1">
              {pins.map((pin) => {
                // A pinned page of the menu follows the language; other pins keep the name they had.
                const page = all.flatMap((area) => area.pages).find((item) => item.href === pin.path);
                const label = page ? t(page.label) : pin.label;
                return (
                  <li key={pin.path} className="group relative">
                    <AppLink href={pin.path} className={cn(row, 'pr-9')}>
                      <Icon name="pin" />
                      <span className="truncate">{label}</span>
                    </AppLink>
                    <button
                      type="button"
                      aria-label={`${t('Unpin')}: ${label}`}
                      title={t('Unpin')}
                      onClick={() => toggle(pin)}
                      className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-control text-side-muted opacity-0 group-hover:opacity-100 hover:bg-side-active hover:text-side-ink focus-visible:opacity-100"
                    >
                      <Icon name="close" className="size-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <div className="mt-auto space-y-1 pt-6">
          {all
            .filter((area) => area.key === 'admin')
            .map((area) => (
              <AreaRow key={area.key} area={area} />
            ))}
          <NavLink href={`${homeHref(server.id)}/help`} className={row} activeClassName="bg-side-active text-side-ink">
            <Icon name="help" />
            {t('Help')}
          </NavLink>
        </div>
      </div>
      <div className="-mx-4 flex shrink-0 items-center gap-1 border-t border-side-line px-4 pt-3">
        <PersonButton
          id={me.id}
          className="flex flex-1 items-center gap-3 px-2 py-1.5 transition-colors duration-120 hover:bg-side-hover"
        >
          <Avatar id={me.id} name={me.name} url={me.avatarUrl} />
          <span className="min-w-0">
            <PersonName id={me.id} className="look-side text-small font-medium" />
            {coins != null && <span className="block text-caption text-side-muted">{t.count('Coins', coins)}</span>}
          </span>
        </PersonButton>
        <AccountMenu
          trigger={
            <button
              type="button"
              aria-label={t('Account')}
              title={t('Account')}
              className="grid size-9.5 place-items-center rounded-control text-side-muted hover:bg-side-hover hover:text-side-ink"
            >
              <Icon name="more" />
            </button>
          }
        />
      </div>
    </nav>
  );
}

/** One area: a link when it is a single page, otherwise it opens its pages below. */
function AreaRow({ area }: { area: Area }) {
  const t = useText();
  const isOpen = useIsOpen();
  const hasOpenPage = area.pages.some((page) => isOpen(page.href));
  const [choice, setChoice] = useState<boolean>();
  // Open while one of its pages is, until the person folds it.
  const open = choice ?? hasOpenPage;
  const group = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  // When the person opens it, the menu scrolls along until all of it is in sight; one that is too tall starts at its name.
  useEffect(() => {
    if (!choice || !group.current) return;
    const unfolding = new ResizeObserver(() => {
      group.current?.scrollIntoView({ block: 'nearest' });
      if (list.current && list.current.clientHeight >= list.current.scrollHeight) unfolding.disconnect();
    });
    unfolding.observe(group.current);
    return () => unfolding.disconnect();
  }, [choice]);
  const inside = (
    <>
      <Icon name={area.icon} />
      <span className="flex-1 truncate text-left">{t(area.label)}</span>
      <Count area={area.key} />
    </>
  );
  const [first] = area.pages;
  if (area.pages.length === 1 && first && area.key !== 'other')
    return (
      <>
        <NavLink href={first.href} className={row} activeClassName="bg-side-active text-side-ink">
          {inside}
        </NavLink>
        {area.key === 'groups' && <MyGroups />}
      </>
    );
  return (
    <div ref={group} className="scroll-my-3">
      <button type="button" aria-expanded={open} onClick={() => setChoice(!open)} className={row}>
        {inside}
        <Icon
          name="chevron"
          className={cn(
            'size-4 opacity-60 motion-safe:transition-transform motion-safe:duration-180',
            open && 'rotate-180',
          )}
        />
      </button>
      {/* Grid rows animate from 0 to the content's own height. */}
      <div
        className={cn(
          'grid motion-safe:transition-[grid-template-rows] motion-safe:duration-180',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <ul ref={list} className="ml-5 min-h-0 overflow-hidden border-l border-side-line pl-2" inert={!open}>
          {area.pages.map((page) => (
            <li key={page.href}>
              <NavLink
                href={page.href}
                className={cn(row, 'min-h-9 text-small')}
                activeClassName="bg-side-active text-side-ink"
              >
                <Icon name={page.icon} className="size-4.5" />
                <span className="flex-1 truncate">{t(page.label)}</span>
                <PageCount page={page} />
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** The member's own groups under Groups. */
function MyGroups() {
  const { server, queries } = useServer();
  const { data } = useQuery(queries.groups);
  if (!data?.length) return null;
  return (
    <ul className="mt-1 ml-5 border-l border-side-line pl-2">
      {data.slice(0, 8).map((group) => (
        <li key={group.id}>
          <NavLink
            href={groupHref(server.id, group.id)}
            className={cn(row, 'min-h-9 text-small')}
            activeClassName="bg-side-active text-side-ink"
          >
            <GroupTile server={server.id} group={group} className="size-5 text-[0.5rem]" />
            <span className="truncate">{group.name}</span>
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

/** How many events or votes wait for an answer. */
function PageCount({ page }: { page: Page }) {
  const t = useText();
  const count = useCounts().ofPage(page);
  if (count === 0) return null;
  return (
    <span className="font-semibold text-side-count">
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">, {t.count('WaitingCount', count)}</span>
    </span>
  );
}

export function Count({ area }: { area: AreaKey }) {
  const t = useText();
  const count = useCounts().of(area);
  if (count === 0) return null;
  return (
    <span className="font-semibold text-small text-side-count">
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">, {t.count('WaitingCount', count)}</span>
    </span>
  );
}
