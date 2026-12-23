import { useState } from 'react';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { PersonInSheet } from '@/people/PersonCard';
import { AccountMenu } from './AccountMenu';
import { NavLink, useIsOpen } from './NavLink';
import { NoticeBell } from './NoticeBell';
import { type Area, areasFor, homeHref } from './nav';
import { usePins } from './pins';
import { useServer } from './ServerContext';
import { ServerSwitcher } from './ServerSwitcher';
import { useCounts } from './useCounts';

/** The top of the page on a phone: the server, search and the bell. */
export function PhoneTop({ onSearch }: { onSearch: () => void }) {
  const t = useText();
  return (
    <div className="sticky top-0 z-30 flex items-center gap-1 bg-bg/95 px-2 py-2 backdrop-blur-sm md:hidden">
      <div className="min-w-0 flex-1">
        <ServerSwitcher compact />
      </div>
      <IconButton label={t('Search')} onClick={onSearch} className="border-transparent">
        <Icon name="search" />
      </IconButton>
      <NoticeBell className="border-transparent" />
    </div>
  );
}

const tab =
  'icon-host flex min-h-14 flex-col items-center justify-center gap-1 rounded-control text-caption font-medium';

/** The bar at the bottom of a phone. Areas with several pages open a sheet with them. */
export function PhoneBar() {
  const t = useText();
  const { server, session } = useServer();
  const counts = useCounts();
  const isOpen = useIsOpen();
  const [open, setOpen] = useState<'plan' | 'games' | 'more' | null>(null);
  // What the sheet shows while it slides away.
  const [shown, setShown] = useState<'plan' | 'games' | 'more'>('more');
  const all = areasFor(server.id, server.administrator, session.botOwner);
  const inBar = all.filter((area) => ['home', 'plan', 'groups', 'games'].includes(area.key));
  const rest = all.filter((area) => ['server', 'me', 'other', 'admin'].includes(area.key));
  const show = (key: 'plan' | 'games' | 'more') => {
    setShown(key);
    setOpen(key);
  };
  const waiting = counts.of('admin');
  return (
    <>
      <nav
        aria-label={t('Menu')}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-side-line bg-side px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] text-side-muted md:hidden"
      >
        <ul className="grid grid-cols-5 gap-1">
          {inBar.map((area) => {
            const count = counts.of(area.key);
            const inside = (
              <>
                <Icon name={area.icon} />
                <span className={cn('max-w-full truncate', count > 0 && 'text-side-count')}>
                  {t(area.label)}
                  {count > 0 && (
                    <>
                      <span aria-hidden="true"> {count}</span>
                      <span className="sr-only">, {t.count('WaitingCount', count)}</span>
                    </>
                  )}
                </span>
              </>
            );
            const [first] = area.pages;
            return (
              <li key={area.key}>
                {area.pages.length === 1 && first ? (
                  <NavLink
                    href={first.href}
                    className={cn(tab, 'w-full')}
                    activeClassName="bg-side-active text-side-ink"
                  >
                    {inside}
                  </NavLink>
                ) : (
                  <button
                    type="button"
                    className={cn(
                      tab,
                      'w-full',
                      area.pages.some((page) => isOpen(page.href)) && 'bg-side-active text-side-ink',
                    )}
                    onClick={() => show(area.key as 'plan' | 'games')}
                  >
                    {inside}
                  </button>
                )}
              </li>
            );
          })}
          <li>
            <button type="button" className={cn(tab, 'w-full')} onClick={() => show('more')}>
              <Icon name="more" />
              <span className={cn(waiting > 0 && 'text-side-count')}>
                {t('Area_More')}
                {waiting > 0 && ` ${waiting}`}
              </span>
            </button>
          </li>
        </ul>
      </nav>
      <Sheet
        side="bottom"
        open={open !== null}
        onOpenChange={(next) => !next && setOpen(null)}
        title={t(shown === 'more' ? 'Area_More' : shown === 'plan' ? 'Area_Plan' : 'Area_Games')}
      >
        {shown === 'more' ? (
          <More areas={rest} close={() => setOpen(null)} />
        ) : (
          <Pages area={all.find((area) => area.key === shown)} close={() => setOpen(null)} />
        )}
      </Sheet>
    </>
  );
}

const sheetRow = 'icon-host flex min-h-12 items-center gap-3 rounded-control px-2 text-body hover:bg-hover';

const Pages = ({ area, close }: { area: Area | undefined; close: () => void }) => {
  const t = useText();
  return (
    <ul>
      {area?.pages.map((page) => (
        <li key={page.href}>
          <NavLink href={page.href} className={sheetRow} activeClassName="bg-surface-2" onClick={close}>
            <Icon name={page.icon} className="text-text-muted" />
            {t(page.label)}
          </NavLink>
        </li>
      ))}
    </ul>
  );
};

function More({ areas, close }: { areas: Area[]; close: () => void }) {
  const t = useText();
  const { server, session, person } = useServer();
  const { coins } = useCounts();
  const { pins } = usePins();
  const me = person(session.userId);
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <PersonInSheet id={me.id} leave={close} className="flex min-h-11 flex-1 items-center gap-3">
          <Avatar id={me.id} name={me.name} url={me.avatarUrl} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{me.name}</span>
            {coins != null && <span className="block text-caption text-text-muted">{t.count('Coins', coins)}</span>}
          </span>
        </PersonInSheet>
        <AccountMenu
          trigger={
            <IconButton label={t('Account')}>
              <Icon name="settings" />
            </IconButton>
          }
        />
      </div>
      <NavLink
        href={`${homeHref(server.id)}/help`}
        className={cn(sheetRow, 'border border-border-strong px-3')}
        activeClassName="bg-surface-2"
        onClick={close}
      >
        <Icon name="help" className="text-text-muted" />
        {t('Help')}
      </NavLink>
      {pins.length > 0 && (
        <section>
          <h3 className="mb-1 text-caption text-text-subtle">{t('Pinned')}</h3>
          <ul>
            {pins.map((pin) => (
              <li key={pin.path}>
                <AppLink href={pin.path} className={sheetRow} onClick={close}>
                  <Icon name="pin" className="text-text-muted" />
                  {pin.label}
                </AppLink>
              </li>
            ))}
          </ul>
        </section>
      )}
      {areas.map((area) => (
        <section key={area.key}>
          <h3 className="mb-1 text-caption text-text-subtle">{t(area.label)}</h3>
          <Pages area={area} close={close} />
        </section>
      ))}
    </div>
  );
}
