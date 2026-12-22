import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { LineupsPage } from '@/api/generated';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { inputClass, Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Library } from './Library';
import { Spots } from './Spots';

type View = 'lineups' | 'positions';

/** The server's grenade videos on a map, or the names and shapes of the map's spots. */
export function Lineups({ map, view }: { map: string | undefined; view: View }) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.lineups)} skeleton="h-120">
      {(page) => <Chosen page={page} wanted={map} view={view} />}
    </Loaded>
  );
}

function Chosen({ page, wanted, view }: { page: LineupsPage; wanted: string | undefined; view: View }) {
  const t = useText();
  const { server, format } = useServer();
  const navigate = useNavigate();
  const counts = new Map<string, number>();
  for (const { map, side } of page.lineups) if (side) counts.set(map, (counts.get(map) ?? 0) + 1);
  const most = page.maps.toSorted((one, other) => (counts.get(other.id) ?? 0) - (counts.get(one.id) ?? 0))[0];
  const map = page.maps.find(({ id }) => id === wanted) ?? most;
  if (!map) return null;
  const choose = (id: string) =>
    void navigate({
      to: '/servers/$serverId/games/{-$game}/{-$tab}',
      params: { serverId: server.id, game: 'cs2', tab: view },
      search: { map: id },
      replace: true,
      resetScroll: false,
    });
  const count = (id: string) => (view === 'lineups' ? (counts.get(id) ?? 0) : undefined);
  return (
    <div className="page-in space-y-5">
      <select
        aria-label={t('Ph_Map')}
        value={map.id}
        onChange={(event) => choose(event.target.value)}
        className={cn(inputClass, 'md:hidden')}
      >
        {page.maps.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
            {count(id) ? ` (${count(id)})` : ''}
          </option>
        ))}
      </select>
      <fieldset
        aria-label={t('Ph_Map')}
        className="grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2 max-md:hidden"
      >
        {page.maps.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === map.id}
            onClick={() => choose(id)}
            className="flex min-h-11 items-center justify-center gap-2 rounded-control border border-border-strong px-2 font-medium transition-colors duration-120 hover:border-border-hover hover:bg-hover aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset"
          >
            {name}
            {count(id) !== undefined && (
              <span className="text-small text-text-subtle">{format.number(count(id) ?? 0)}</span>
            )}
          </button>
        ))}
      </fieldset>
      {view === 'lineups' ? (
        <Library key={map.id} page={page} map={map} />
      ) : (
        <Spots key={map.id} map={map} lineups={page.lineups} />
      )}
    </div>
  );
}
