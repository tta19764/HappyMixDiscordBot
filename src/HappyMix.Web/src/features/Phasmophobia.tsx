import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Fold } from '@/admin/parts';
import { Badge } from '@/components/ui';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Finder } from './Finder';
import { noNotes } from './fit';
import { Ghosts } from './Ghosts';
import { Maps } from './Maps';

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
