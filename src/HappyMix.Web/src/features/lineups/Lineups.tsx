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
export function Lineups({ map, spot, view }: { map: string | undefined; spot: string | undefined; view: View }) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.lineups)} skeleton="h-120">
      {(page) => <Chosen page={page} wanted={map} spot={spot} view={view} />}
    </Loaded>
  );
}

interface Props {
  page: LineupsPage;
  wanted: string | undefined;
  /** The spot whose lineups were asked for. */
  spot: string | undefined;
  view: View;
}

function Chosen({ page, wanted, spot, view }: Props) {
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
  const groups = [
    { title: 'Ln_Pool' as const, maps: page.maps.filter(({ inPool }) => inPool) },
    { title: 'Ln_OtherMaps' as const, maps: page.maps.filter(({ inPool }) => !inPool) },
  ].filter(({ maps }) => maps.length > 0);
  const count = (id: string) => (view === 'lineups' ? (counts.get(id) ?? 0) : undefined);
  return (
    <div className="page-in space-y-5">
      <select
        aria-label={t('Ph_Map')}
        value={map.id}
        onChange={(event) => choose(event.target.value)}
        className={cn(inputClass, 'md:hidden')}
      >
        {groups.map(({ title, maps }) => (
          <optgroup key={title} label={t(title)}>
            {maps.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
                {count(id) ? ` (${count(id)})` : ''}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <div className="grid gap-4 max-md:hidden xl:grid-cols-[minmax(0,1fr)_auto]">
        {groups.map(({ title, maps }) => (
          <fieldset key={title} className="min-w-0">
            <legend className="mb-1.5 text-small text-text-muted">{t(title)}</legend>
            <div className="flex flex-wrap gap-2">
              {maps.map(({ id, name, imageUrl }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={id === map.id}
                  onClick={() => choose(id)}
                  className="flex min-h-14 items-center gap-2 rounded-control border border-border-strong px-2.5 font-medium transition-colors duration-120 hover:border-border-hover hover:bg-hover aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset"
                >
                  {imageUrl && (
                    <img
                      src={imageUrl}
                      alt=""
                      className="size-10 rounded-[4px] bg-[#15171b] object-contain brightness-150"
                    />
                  )}
                  {name}
                  {!!count(id) && <span className="text-small text-text-subtle">{format.number(count(id) ?? 0)}</span>}
                </button>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      {view === 'lineups' ? (
        <Library key={`${map.id} ${spot}`} page={page} map={map} start={spot} />
      ) : (
        <Spots key={map.id} map={map} lineups={page.lineups} />
      )}
    </div>
  );
}
