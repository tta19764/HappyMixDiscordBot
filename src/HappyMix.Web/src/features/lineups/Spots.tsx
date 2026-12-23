import { useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  type Lineup,
  type LineupMap,
  type LineupPosition,
  removeLineupPosition,
  removeMapImage,
  type ShapePoint,
  saveLineupPosition,
} from '@/api/generated';
import { client } from '@/api/generated/client.gen';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card } from '@/components/ui';
import { Block, Confirm } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty, Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { refresh } from './Library';
import { MapBoard, MapShape, placed } from './MapBoard';
import { mostPoints, polygon, rectangle, spotAt } from './shapes';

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

/** A map's spots: their names in three languages and where they are. */
export function Spots({ map, lineups }: { map: LineupMap; lineups: Lineup[] }) {
  const t = useText();
  const { server } = useServer();
  const [draft, setDraft] = useState<Draft>();
  const [start, setStart] = useState<ShapePoint>();
  const [text, setText] = useState('');
  const [removing, setRemoving] = useState<LineupPosition>();
  const path = { guildId: server.id, map: map.id };
  const close = () => {
    setDraft(undefined);
    setStart(undefined);
  };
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
  const wanted = text.trim().toLocaleLowerCase();
  const found = map.positions.filter((position) =>
    [position.name, position.nameUk, position.nameRu].some((name) => name?.toLocaleLowerCase().includes(wanted)),
  );
  const used = (name: string) =>
    lineups.filter(
      (lineup) => lineup.map === map.id && lineup.landing?.toLocaleLowerCase() === name.toLocaleLowerCase(),
    ).length;
  const open = map.positions.find((position) => position.name === draft?.original);
  const release = (point: ShapePoint) => {
    if (!draft) {
      const spot = spotAt(map.positions, point);
      if (spot) setDraft(draftOf(spot));
      return;
    }
    if (!start) return;
    const dragged = Math.abs(point.x - start.x) > still && Math.abs(point.y - start.y) > still;
    setStart(undefined);
    if (dragged) setDraft({ ...draft, shape: rectangle(start, point) });
    else if (draft.shape.length < mostPoints) setDraft({ ...draft, shape: [...draft.shape, point] });
  };
  const few = draft && draft.shape.length > 0 && draft.shape.length < 3;
  return (
    <>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-4">
          {map.imageUrl ? (
            <>
              <MapBoard
                map={map}
                // Drawing on a phone must not scroll the page.
                className={cn('mx-auto max-w-180', draft ? 'cursor-crosshair touch-none' : 'cursor-pointer')}
                onDown={(point, event) => {
                  if (!draft) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setStart(point);
                }}
                onUp={release}
                over={
                  <>
                    {map.positions
                      .filter((position) => position.shape.length > 0 && position.name !== draft?.original)
                      .map((position) => (
                        <span
                          key={position.name}
                          style={placed(position.shape)}
                          className={cn(
                            'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-[3px] bg-black/65 px-1.5 text-caption whitespace-nowrap text-white',
                            draft && 'opacity-50',
                          )}
                        >
                          {position.label}
                        </span>
                      ))}
                    {draft?.shape.map((point) => (
                      <span
                        key={`${point.x}-${point.y}`}
                        style={placed([point])}
                        className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-black bg-c-amber"
                      />
                    ))}
                  </>
                }
              >
                {map.positions
                  .filter((position) => position.name !== draft?.original)
                  .map((position) => (
                    <MapShape key={position.name} points={position.shape} look={draft ? 'plain' : 'spot'} />
                  ))}
                {draft &&
                  (draft.shape.length > 2 ? (
                    <MapShape points={draft.shape} look="chosen" />
                  ) : (
                    <polyline
                      points={polygon(draft.shape)}
                      vectorEffect="non-scaling-stroke"
                      className="fill-none stroke-c-amber stroke-2"
                    />
                  ))}
              </MapBoard>
              <p className="text-small text-text-muted">{t(draft ? 'Ln_DrawHint' : 'Ln_SpotsHint')}</p>
            </>
          ) : (
            <Empty
              title={t('Ln_NoPicture')}
              body={t(server.administrator ? 'Ln_NoPictureAdmin' : 'Ln_NoPictureMember')}
            />
          )}
          {server.administrator && <MapPicture map={map} />}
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
                    {t(few ? 'Ln_FewDots' : draft.shape.length > 0 ? 'Ln_Drawn' : 'Ln_NotDrawnYet')}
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
            <ul className="space-y-1.5">
              {found.map((position) => (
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
                    {position.shape.length > 0 && <Badge tone="good">{t('Ln_OnMap')}</Badge>}
                  </button>
                </li>
              ))}
            </ul>
            {found.length === 0 && <p className="text-text-muted">{t('Ln_NoSpot')}</p>}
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

const most = 4 * 1024 * 1024;

/** For administrators: the picture everything is drawn on. */
function MapPicture({ map }: { map: LineupMap }) {
  const t = useText();
  const { server } = useServer();
  const input = useRef<HTMLInputElement>(null);
  const [asking, setAsking] = useState(false);
  const upload = useChange<File>({
    refresh,
    send: (file) =>
      client.put({
        url: `/api/v1/servers/${server.id}/games/cs2/lineups/maps/${map.id}/image`,
        body: file,
        bodySerializer: null,
        headers: { 'Content-Type': file.type },
        throwOnError: true,
      }),
    done: 'Ln_PictureSaved',
  });
  const remove = useChange({
    refresh,
    send: () => removeMapImage({ path: { guildId: server.id, map: map.id }, throwOnError: true }),
    done: 'Ln_PictureRemoved',
    after: () => setAsking(false),
  });
  return (
    <Card className="space-y-3 p-4">
      <div>
        <h2 className="font-semibold">{t('Ln_Picture', map.name)}</h2>
        <p className="mt-1 text-small text-text-muted">{t('Ln_PictureHelp')}</p>
      </div>
      <input
        ref={input}
        type="file"
        aria-label={t('Ln_Picture', map.name)}
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          if (file.size > most) toast.error(t('Ln_BadPicture'));
          else upload.mutate(file);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button className="flex-1" disabled={upload.isPending} onClick={() => input.current?.click()}>
          <Icon name="picture" />
          {t(upload.isPending ? 'Ln_Uploading' : map.imageUrl ? 'Ln_ReplacePicture' : 'Ln_AddPicture')}
        </Button>
        {map.imageUrl && (
          <Button onClick={() => setAsking(true)}>
            <Icon name="bin" />
            {t('Ln_Remove')}
          </Button>
        )}
      </div>
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={t('Ln_RemovePictureTitle')}
        action={t('Ln_Remove')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      >
        <p>{t('Ln_RemovePictureBody')}</p>
      </Confirm>
    </Card>
  );
}
