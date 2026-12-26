import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Fold } from '@/admin/parts';
import { AppLink } from '@/components/AppLink';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Finder } from './Finder';
import { noNotes } from './fit';
import { Ghosts } from './Ghosts';
import type { GameTab } from './games';
import { Maps } from './Maps';
import { tabLook } from './rooms';
import { ink, Sign } from './Signs';

/** The three parts, each with what it is for; on a phone only the open one says it. */
export function PhasmoTabs({ tabs, open }: { tabs: GameTab[]; open: string | undefined }) {
  const t = useText();
  const { server } = useServer();
  return (
    <nav aria-label="Phasmophobia" className="mb-5">
      <ul className="grid auto-rows-fr grid-cols-3 gap-2 md:gap-3">
        {tabs.map(({ key, label, icon }) => {
          const { color, hint } = tabLook(key);
          return (
            <li key={label} className="flex min-w-0">
              <AppLink
                // The Maps tab leads back to all of them.
                href={`/app/servers/${server.id}/games/phasmophobia${key ? `/${key}` : ''}`}
                aria-label={t(label)}
                aria-describedby={`tab-${label}`}
                aria-current={open === key ? 'page' : undefined}
                className={cn(
                  'icon-host flex w-full min-w-0 items-center gap-3 rounded-card border border-border bg-surface p-3 text-text-muted transition-colors duration-120 hover:border-border-hover hover:text-text',
                  'max-md:flex-col max-md:gap-1.5 max-md:px-1.5 max-md:py-2.5 max-md:text-center',
                  open === key && 'border-brand text-text ring-1 ring-brand ring-inset',
                )}
              >
                <Sign icon={icon} color={ink(color)} className="size-9" />
                <span className="min-w-0">
                  <span className="block font-semibold max-md:text-small">{t(label)}</span>
                  <span id={`tab-${label}`} className="block text-small text-text-muted max-md:sr-only">
                    {t(hint)}
                  </span>
                </span>
              </AppLink>
            </li>
          );
        })}
      </ul>
      <p aria-hidden="true" className="mt-2.5 text-small text-text-muted md:hidden">
        {t(tabLook(open).hint)}
      </p>
    </nav>
  );
}

export function Phasmophobia({
  tab,
  map,
  part,
}: {
  tab: string | undefined;
  map: string | undefined;
  part: string | undefined;
}) {
  const { queries, server } = useServer();
  // Kept here, so a look at a ghost or a map doesn't lose the marks.
  const [notes, setNotes] = useState(noNotes);
  const guide = useQuery(queries.phasmophobia);
  return (
    <div className="space-y-5">
      {tab === 'maps' ? (
        <Maps map={map} part={part} />
      ) : (
        <Loaded query={guide} skeleton="h-120">
          {(data) =>
            tab === 'ghosts' ? (
              <Ghosts ghosts={data.ghosts} evidence={data.evidence} />
            ) : (
              <Finder guide={data} notes={notes} setNotes={setNotes} />
            )
          }
        </Loaded>
      )}
      {server.administrator && !map && <DataReport />}
    </div>
  );
}

const parts: Record<string, TextKey> = { ghosts: 'Ph_Ghosts', maps: 'Ph_Maps' };

/** For administrators: whether the game was patched after the facts were last compared with the wiki. */
function DataReport() {
  const t = useText();
  const { queries, format } = useServer();
  const { data } = useQuery(queries.phasmoData);
  if (!data) return null;
  const old = data.checks.some((check) => check.needsCheck);
  return (
    <Fold
      title={t(old ? 'Ph_DataOld' : 'Ph_DataOk')}
      hint={t('Ph_DataAdmins')}
      aside={<Badge tone={old ? 'warn' : 'good'}>{t(old ? 'Ph_DataCheck' : 'Ph_DataFine')}</Badge>}
    >
      <p className="text-text-muted">{t('Ph_DataHelp')}</p>
      <ul className="space-y-2">
        {data.checks.map(({ check, needsCheck }) => (
          <li key={check.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <b className="font-medium">{t(parts[check.id] ?? 'Ph_Evidence')}</b>
            <span className="flex-1 text-small text-text-muted">
              {t('Ph_DataChecked', format.date(check.checkedOn), check.gameVersion ?? t('Ph_DataNoVersion'))}
            </span>
            <Badge tone={needsCheck ? 'warn' : 'good'}>{t(needsCheck ? 'Ph_DataCheck' : 'Ph_DataFine')}</Badge>
          </li>
        ))}
      </ul>
      {data.patch ? (
        <a
          href={data.patch.url}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-10 items-center rounded-control border border-border-strong px-3 text-small font-medium hover:border-border-hover hover:bg-hover"
        >
          {t('Ph_DataPatch', data.patch.title, format.date(data.patch.date))}
        </a>
      ) : (
        <p className="text-small text-text-muted">{t('Ph_DataNoPatch')}</p>
      )}
    </Fold>
  );
}
