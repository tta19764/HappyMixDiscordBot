import { useState } from 'react';
import {
  type Lineup,
  type LineupMap,
  type LineupPosition,
  removeLineupPosition,
  type ShapePoint,
  saveLineupPosition,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button } from '@/components/ui';
import { Block, Confirm, Toggle } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty, Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { zoneLooks } from '../names';
import { refresh } from './Library';
import { AllShapes, MapBoard, MapShape, ZoneDot } from './MapBoard';
import { MapLook } from './MapLook';
import { byZone, called, mostPoints, polygon, rectangle, spotAt } from './shapes';

interface Draft {
  original: string | null;
  name: string;
  nameUk: string;
  nameRu: string;
  shape: ShapePoint[];
}

const draftOf = (position?: LineupPosition): Draft => ({
  original: position?.name ?? null,
  name: position?.name ?? '',
  nameUk: position?.nameUk ?? '',
  nameRu: position?.nameRu ?? '',
  shape: position?.shape ?? [],
});
/** Moving less than this is a press, not a rectangle. */
const still = 0.02;

/** A map to look at, and behind a switch the same map to change. */
export function Spots({ map, lineups }: { map: LineupMap; lineups: Lineup[] }) {
  const t = useText();
  const [editing, setEditing] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex items-center border-b border-border pb-1">
        <h2 className="min-w-0 flex-1 text-heading font-semibold">{map.name}</h2>
        <Toggle label={t('Ln_EditSpots')} checked={editing} onChange={setEditing} />
      </div>
      {editing ? <EditSpots map={map} lineups={lineups} /> : <MapLook map={map} lineups={lineups} />}
    </div>
  );
}

/** A map's spots: their names in three languages and where they are. */
function EditSpots({ map, lineups }: { map: LineupMap; lineups: Lineup[] }) {
  const t = useText();
  const { server } = useServer();
  const [draft, setDraft] = useState<Draft>();
  const [text, setText] = useState('');
  const [removing, setRemoving] = useState<LineupPosition>();
  const path = { guildId: server.id, map: map.id };
  const close = () => setDraft(undefined);
  const save = useChange<Draft>({
    refresh,
    send: ({ shape, ...names }) => saveLineupPosition({ path, body: { ...names, shape }, throwOnError: true }),
    done: 'Ln_SpotSaved',
    after: close,
  });
  const remove = useChange<LineupPosition>({
    refresh,
    send: ({ name }) => removeLineupPosition({ path, query: { name }, throwOnError: true }),
    done: 'Ln_SpotRemoved',
    after: () => {
      setRemoving(undefined);
      close();
    },
  });
  const show = useChange<LineupPosition>({
    refresh,
    // Only its name: the ready names and shape come back with it.
    send: ({ name }) =>
      saveLineupPosition({
        path,
        body: { original: null, name, nameUk: null, nameRu: null, shape: [] },
        throwOnError: true,
      }),
    done: 'Ln_SpotSaved',
  });
  const found = map.positions.filter((position) => called(position, text));
  const hidden = server.administrator ? map.hidden.filter((position) => called(position, text)) : [];
  const used = (name: string) =>
    lineups.filter(
      (lineup) => lineup.map === map.id && lineup.landing?.toLocaleLowerCase() === name.toLocaleLowerCase(),
    ).length;
  const open = map.positions.find((position) => position.name === draft?.original);
  const draw = (from: ShapePoint, to: ShapePoint) => {
    if (!draft) return;
    if (Math.abs(to.x - from.x) > still && Math.abs(to.y - from.y) > still)
      setDraft({ ...draft, shape: rectangle(from, to) });
    else if (draft.shape.length < mostPoints) setDraft({ ...draft, shape: [...draft.shape, to] });
  };
  const others = map.positions.filter((position) => position.name !== draft?.original);
  // Without a shape of the server's own, the ready one shows.
  const returns = open?.builtIn;
  const few = draft && draft.shape.length > 0 && draft.shape.length < 3;
  return (
    <>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-4">
          {map.imageUrl ? (
            <>
              <MapBoard
                map={map}
                named={others}
                faded={!!draft}
                focus={open?.shape}
                onPress={(point) => {
                  const spot = spotAt(map.positions, point);
                  if (spot) setDraft(draftOf(spot));
                }}
                onDraw={draft && draw}
                over={draft?.shape.map((point) => (
                  <span
                    key={`${point.x}-${point.y}`}
                    style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
                    className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-black bg-white"
                  />
                ))}
              >
                <AllShapes positions={others} look={() => (draft ? 'faint' : 'plain')} />
                {draft &&
                  (draft.shape.length > 2 ? (
                    <MapShape points={draft.shape} look="chosen" />
                  ) : (
                    <polyline
                      points={polygon(draft.shape)}
                      vectorEffect="non-scaling-stroke"
                      className="fill-none stroke-white stroke-2"
                    />
                  ))}
              </MapBoard>
              <p className="text-small text-text-muted">{t(draft ? 'Ln_DrawHint' : 'Ln_SpotsHint')}</p>
            </>
          ) : (
            <Empty title={t('Ln_NoPicture')} body={t('Ln_NoPictureBody')} />
          )}
        </div>
        {draft ? (
          <Block title={t(draft.original === null ? 'Ln_NewSpot' : 'Ln_EditSpot')} className="page-in">
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                save.mutate(draft);
              }}
            >
              {(
                [
                  ['name', 'English'],
                  ['nameUk', 'Українська'],
                  ['nameRu', 'Русский'],
                ] as const
              ).map(([key, language]) => (
                <Field key={key} label={language} hint={key !== 'name' && t('Ln_Optional')}>
                  <input
                    value={draft[key]}
                    maxLength={40}
                    required={key === 'name'}
                    autoComplete="off"
                    onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                    className={inputClass}
                  />
                </Field>
              ))}
              {map.imageUrl && (
                <>
                  <p role="status" className={cn('text-small', few ? 'text-warn' : 'text-text-muted')}>
                    {t(
                      few
                        ? 'Ln_FewDots'
                        : draft.shape.length > 0
                          ? 'Ln_Drawn'
                          : returns
                            ? 'Ln_ShapeReturns'
                            : 'Ln_NotDrawnYet',
                    )}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      disabled={draft.shape.length === 0}
                      onClick={() => setDraft({ ...draft, shape: draft.shape.slice(0, -1) })}
                    >
                      {t('Ln_UndoDot')}
                    </Button>
                    <Button disabled={draft.shape.length === 0} onClick={() => setDraft({ ...draft, shape: [] })}>
                      {t('Ln_ClearShape')}
                    </Button>
                  </div>
                </>
              )}
              <div className="flex gap-2 border-t border-border pt-4">
                <Button
                  type="submit"
                  variant="primary"
                  className="flex-1"
                  busy={save.isPending}
                  disabled={!draft.name.trim() || few}
                >
                  {t('Plan_Save')}
                </Button>
                <Button onClick={close}>{t('Cancel')}</Button>
              </div>
              {open && server.administrator && (
                <Button className="w-full" onClick={() => setRemoving(open)}>
                  <Icon name="bin" />
                  {t(open.builtIn ? 'Ln_HideSpot' : 'Ln_Remove')}
                </Button>
              )}
            </form>
          </Block>
        ) : (
          <div className="min-w-0 space-y-3">
            <Button variant="primary" className="w-full" onClick={() => setDraft(draftOf())}>
              <Icon name="plus" />
              {t('Ln_NewSpot')}
            </Button>
            <input
              type="search"
              aria-label={t('Ln_FindSpot')}
              placeholder={t('Ln_FindSpot')}
              value={text}
              onChange={(event) => setText(event.target.value)}
              className={inputClass}
            />
            {hidden.length > 0 && (
              <section className="space-y-1.5">
                <h3 className="pt-1 text-small font-semibold">
                  {t('Ln_Hidden')} <span className="font-normal text-text-subtle">{hidden.length}</span>
                </h3>
                <ul className="space-y-1.5">
                  {hidden.map((position) => (
                    <li
                      key={position.name}
                      className="flex min-h-11 items-center gap-2 rounded-control border border-dashed border-border-strong py-1 pr-1 pl-3"
                    >
                      <span className="min-w-0 flex-1 truncate font-medium">{position.label}</span>
                      <Button
                        aria-label={`${t('Ln_ShowAgain')}: ${position.label}`}
                        busy={show.isPending && show.variables.name === position.name}
                        onClick={() => show.mutate(position)}
                      >
                        {t('Ln_ShowAgain')}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {byZone(found).map(({ zone, positions }) => (
              <section key={zone ?? 'none'} className="space-y-1.5">
                <h3 className="flex items-center gap-2 pt-1 text-small font-semibold">
                  {zone && <ZoneDot zone={zone} />}
                  {t(zone ? zoneLooks[zone][0] : 'Ln_NoZone')}
                  <span className="font-normal text-text-subtle">{positions.length}</span>
                </h3>
                <ul className="space-y-1.5">
                  {positions.map((position) => (
                    <li key={position.name}>
                      <button
                        type="button"
                        onClick={() => setDraft(draftOf(position))}
                        className="flex min-h-11 w-full items-center gap-2 rounded-control border border-border-strong px-3 py-1.5 text-left transition-colors duration-120 hover:border-border-hover hover:bg-hover"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{position.label}</span>
                          {position.label !== position.name && (
                            <span className="block truncate text-caption text-text-subtle">{position.name}</span>
                          )}
                        </span>
                        {used(position.name) > 0 && <Badge>{t('Ln_UsedBy', used(position.name))}</Badge>}
                        {map.imageUrl && position.shape.length === 0 && <Badge>{t('Ln_OffMap')}</Badge>}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {found.length + hidden.length === 0 && <p className="text-text-muted">{t('Ln_NoSpot')}</p>}
          </div>
        )}
      </div>
      <Confirm
        open={removing !== undefined}
        close={() => setRemoving(undefined)}
        title={t(removing?.builtIn ? 'Ln_HideTitle' : 'Ln_RemoveSpotTitle', removing?.label ?? '')}
        action={t(removing?.builtIn ? 'Ln_HideSpot' : 'Ln_Remove')}
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      >
        <p>{t('Ln_RemoveSpotBody')}</p>
      </Confirm>
    </>
  );
}
