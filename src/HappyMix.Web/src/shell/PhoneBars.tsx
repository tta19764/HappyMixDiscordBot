import { useState } from 'react';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { PersonInSheet } from '@/people/PersonCard';
import { inputClass } from '@/plan/parts';
import { AccountMenu } from './AccountMenu';
import { outsideBar, putInBar } from './bar';
import { NavLink } from './NavLink';
import { NoticeBell } from './NoticeBell';
import { type Area, homeHref } from './nav';
import { usePins } from './pins';
import { useServer } from './ServerContext';
import { ServerSwitcher } from './ServerSwitcher';
import { useBar } from './useBar';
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
  'icon-host flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-control text-[0.6875rem] leading-4 font-medium max-[400px]:text-[0.65rem] max-[400px]:tracking-tight';

/** The number under an icon of the bar, or at the end of a row. */
const Waiting = ({ count }: { count: number }) => {
  const t = useText();
  if (count === 0) return null;
  return (
    <>
      <span aria-hidden="true"> {count}</span>
      <span className="sr-only">, {t.count('WaitingCount', count)}</span>
    </>
  );
};

/** The bar at the bottom of a phone: Home, the pages this person chose, and More with the rest. */
export function PhoneBar() {
  const t = useText();
  const { server } = useServer();
  const counts = useCounts();
  const { areas, pages, ready } = useBar();
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const rest = outsideBar(areas, pages);
  const waiting = rest.flatMap((area) => area.pages).reduce((sum, page) => sum + counts.waitingOn(page), 0);
  return (
    <>
      <nav
        aria-label={t('Menu')}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-side-line bg-side px-1 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] text-side-muted md:hidden"
      >
        <ul className="grid grid-cols-6">
          <li>
            <NavLink href={homeHref(server.id)} className={tab} activeClassName="bg-side-active text-side-ink">
              <Icon name="home" />
              <span className="max-w-full truncate">{t('Area_Home')}</span>
            </NavLink>
          </li>
          {pages.map((page) => {
            const count = counts.waitingOn(page);
            return (
              <li key={page.key} className={cn('min-w-0', !ready && 'invisible')}>
                <NavLink href={page.href} className={tab} activeClassName="bg-side-active text-side-ink">
                  <Icon name={page.icon} />
                  <span className={cn('max-w-full truncate', count > 0 && 'text-side-count')}>
                    {t(page.short)}
                    <Waiting count={count} />
                  </span>
                </NavLink>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              className={tab}
              onClick={() => {
                setChoosing(false);
                setOpen(true);
              }}
            >
              <Icon name="more" />
              <span className={cn(waiting > 0 && 'text-side-count')}>
                {t('Area_More')}
                <Waiting count={waiting} />
              </span>
            </button>
          </li>
        </ul>
      </nav>
      <Sheet
        side="bottom"
        open={open}
        onOpenChange={setOpen}
        title={t(choosing ? 'Bar_Title' : 'Area_More')}
        description={choosing ? t('Bar_Hint') : undefined}
      >
        {choosing ? <ChooseBar /> : <More areas={rest} choose={() => setChoosing(true)} close={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}

/** Which page is in which place of the bar. */
function ChooseBar() {
  const t = useText();
  const { all, pages, save } = useBar();
  const keys = pages.map((page) => page.key);
  return (
    <div className="space-y-4">
      {pages.map((chosen, place) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: A place stays the same place whatever page is in it.
        <label key={place} className="block">
          <span className="mb-1 block text-small text-text-muted">{t('Bar_Place', place + 1)}</span>
          <select
            value={chosen.key}
            onChange={(event) => save(putInBar(keys, place, event.target.value))}
            className={inputClass}
          >
            {all.map((page) => (
              <option key={page.key} value={page.key}>
                {t(page.label)}
              </option>
            ))}
          </select>
        </label>
      ))}
      <Button onClick={() => save([])}>{t('EditHome_Reset')}</Button>
    </div>
  );
}

const sheetRow = 'icon-host flex min-h-12 items-center gap-3 rounded-control px-2 text-body hover:bg-hover';

const Pages = ({ area, close }: { area: Area; close: () => void }) => {
  const t = useText();
  const counts = useCounts();
  return (
    <ul>
      {area.pages.map((page) => (
        <li key={page.href}>
          <NavLink href={page.href} className={sheetRow} activeClassName="bg-surface-2" onClick={close}>
            <Icon name={page.icon} className="text-text-muted" />
            <span className={cn(counts.waitingOn(page) > 0 && 'font-medium')}>
              {t(page.label)}
              <Waiting count={counts.waitingOn(page)} />
            </span>
          </NavLink>
        </li>
      ))}
    </ul>
  );
};

function More({ areas, choose, close }: { areas: Area[]; choose: () => void; close: () => void }) {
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
      <button type="button" className={cn(sheetRow, 'w-full border border-border-strong px-3')} onClick={choose}>
        <Icon name="settings" className="text-text-muted" />
        {t('Bar_Title')}
      </button>
    </div>
  );
}
