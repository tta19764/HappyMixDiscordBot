import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Polyline } from 'react-native-svg';
import {
  type Lineup,
  type LineupMap,
  type LineupPosition,
  removeLineupPosition,
  removeMapImage,
  type ShapePoint,
  saveLineupPosition,
} from '@/api/generated';
import { byZone, mostPoints, polygon, rectangle, spotAt } from '@/features/lineups/shapes';
import { zoneLooks } from '@/features/names';
import { useChange } from '../../changes';
import { type PickedPicture, pickPicture, sendFile } from '../../files';
import { useServer, useText } from '../../server';
import { Badge, Button, Confirm, Empty, Input, Rows, Section, Txt, useToast } from '../../ui';
import { parts } from './Lineups';
import { AllShapes, At, MapBoard, MapShape, ZoneDot } from './MapBoard';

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
  const [text, setText] = useState('');
  const [removing, setRemoving] = useState<LineupPosition>();
  const path = { guildId: server.id, map: map.id };
  const close = () => setDraft(undefined);
  const save = useChange<Draft>({
    parts,
    send: ({ shape, ...names }) => saveLineupPosition({ path, body: { ...names, shape }, throwOnError: true }),
    done: () => t('Ln_SpotSaved'),
    after: close,
  });
  const remove = useChange<LineupPosition>({
    parts,
    send: ({ name }) => removeLineupPosition({ path, query: { name }, throwOnError: true }),
    done: () => t('Ln_SpotRemoved'),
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
  const draw = (from: ShapePoint, to: ShapePoint) => {
    if (!draft) return;
    if (Math.abs(to.x - from.x) > still && Math.abs(to.y - from.y) > still)
      setDraft({ ...draft, shape: rectangle(from, to) });
    else if (draft.shape.length < mostPoints) setDraft({ ...draft, shape: [...draft.shape, to] });
  };
  const others = map.positions.filter((position) => position.name !== draft?.original);
  // Without a shape of the server's own, the one on the game's picture shows.
  const returns = open?.builtIn && map.gamePicture && !map.ownPicture;
  const few = !!draft && draft.shape.length > 0 && draft.shape.length < 3;
  return (
    <>
      {map.imageUrl ? (
        <>
          <MapBoard
            // A press and a drawing need different handlers.
            key={draft ? 'draw' : 'press'}
            map={map}
            onPress={(point) => {
              const spot = spotAt(map.positions, point);
              if (spot) setDraft(draftOf(spot));
            }}
            onDraw={draft && draw}
            named={others}
            faded={!!draft}
            over={draft?.shape.map((point) => (
              <At key={`${point.x}-${point.y}`} point={point}>
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    borderWidth: 2,
                    borderColor: '#000000',
                    backgroundColor: '#ffffff',
                  }}
                />
              </At>
            ))}
          >
            <AllShapes positions={others} look={() => (draft ? 'faint' : 'plain')} />
            {draft &&
              (draft.shape.length > 2 ? (
                <MapShape points={draft.shape} look="chosen" />
              ) : (
                draft.shape.length > 0 && (
                  <Polyline
                    points={polygon(draft.shape)}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                  />
                )
              ))}
          </MapBoard>
          <Txt size="small" tone="muted">
            {t(draft ? 'Ln_DrawHint' : 'Ln_SpotsHint')}
          </Txt>
        </>
      ) : (
        <Empty title={t('Ln_NoPicture')} body={t(server.administrator ? 'Ln_NoPictureAdmin' : 'Ln_NoPictureMember')} />
      )}
      {draft ? (
        <Section title={t(draft.original === null ? 'Ln_NewSpot' : 'Ln_EditSpot')}>
          {(
            [
              ['name', 'English'],
              ['nameUk', 'Українська'],
              ['nameRu', 'Русский'],
            ] as const
          ).map(([key, language]) => (
            <Input
              key={key}
              label={language}
              hint={key === 'name' ? undefined : t('Ln_Optional')}
              value={draft[key]}
              maxLength={40}
              onChangeText={(value) => setDraft({ ...draft, [key]: value })}
            />
          ))}
          {map.imageUrl && (
            <>
              <Txt size="small" tone={few ? 'warn' : 'muted'}>
                {t(
                  few
                    ? 'Ln_FewDots'
                    : draft.shape.length > 0
                      ? 'Ln_Drawn'
                      : returns
                        ? 'Ln_ShapeReturns'
                        : 'Ln_NotDrawnYet',
                )}
              </Txt>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button
                  style={{ flex: 1 }}
                  disabled={draft.shape.length === 0}
                  onPress={() => setDraft({ ...draft, shape: draft.shape.slice(0, -1) })}
                >
                  {t('Ln_UndoDot')}
                </Button>
                <Button
                  style={{ flex: 1 }}
                  disabled={draft.shape.length === 0}
                  onPress={() => setDraft({ ...draft, shape: [] })}
                >
                  {t('Ln_ClearShape')}
                </Button>
              </View>
            </>
          )}
          <Button
            kind="primary"
            busy={save.isPending}
            disabled={!draft.name.trim() || few}
            onPress={() => save.mutate(draft)}
          >
            {t('Plan_Save')}
          </Button>
          <Button onPress={close}>{t('Cancel')}</Button>
          {open && server.administrator && (
            <Button icon="bin" kind="danger" onPress={() => setRemoving(open)}>
              {t(open.builtIn ? 'Ln_HideSpot' : 'Ln_Remove')}
            </Button>
          )}
        </Section>
      ) : (
        <>
          <Button icon="plus" kind="primary" onPress={() => setDraft(draftOf())}>
            {t('Ln_NewSpot')}
          </Button>
          {server.administrator && <MapPicture map={map} />}
          <Input label={t('Ln_FindSpot')} value={text} onChangeText={setText} />
          {found.length === 0 ? (
            <Txt tone="muted">{t('Ln_NoSpot')}</Txt>
          ) : (
            byZone(found).map(({ zone, positions }) => (
              <View key={zone ?? 'none'} style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {zone && <ZoneDot zone={zone} />}
                  <Txt bold>{`${t(zone ? zoneLooks[zone][0] : 'Ln_NoZone')} (${positions.length})`}</Txt>
                </View>
                <Rows>
                  {positions.map((position) => (
                    <Pressable
                      key={position.name}
                      accessibilityRole="button"
                      onPress={() => setDraft(draftOf(position))}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, padding: 12 }}
                    >
                      <View style={{ flex: 1 }}>
                        <Txt>{position.label}</Txt>
                        {position.label !== position.name && (
                          <Txt size="caption" tone="subtle">
                            {position.name}
                          </Txt>
                        )}
                      </View>
                      {used(position.name) > 0 && <Badge>{t('Ln_UsedBy', used(position.name))}</Badge>}
                      {map.imageUrl && position.shape.length === 0 && <Badge>{t('Ln_OffMap')}</Badge>}
                    </Pressable>
                  ))}
                </Rows>
              </View>
            ))
          )}
        </>
      )}
      <Confirm
        open={removing !== undefined}
        close={() => setRemoving(undefined)}
        title={t(removing?.builtIn ? 'Ln_HideTitle' : 'Ln_RemoveSpotTitle', removing?.label ?? '')}
        body={t('Ln_RemoveSpotBody')}
        action={t(removing?.builtIn ? 'Ln_HideSpot' : 'Ln_Remove')}
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </>
  );
}

/** For administrators: the picture everything is drawn on. */
function MapPicture({ map }: { map: LineupMap }) {
  const t = useText();
  const toast = useToast();
  const { server } = useServer();
  const [asking, setAsking] = useState(false);
  /** The game's picture shows now. */
  const ready = map.gamePicture && !map.ownPicture;
  const upload = useChange<PickedPicture>({
    parts,
    send: ({ picture }) => sendFile(`/api/v1/servers/${server.id}/games/cs2/lineups/maps/${map.id}/image`, picture),
    done: () => t('Ln_PictureSaved'),
  });
  const remove = useChange({
    parts,
    send: () => removeMapImage({ path: { guildId: server.id, map: map.id }, throwOnError: true }),
    done: () => t('Ln_PictureRemoved'),
    after: () => setAsking(false),
  });
  const pick = async () => {
    const picked = await pickPicture({ most: 2048, megabytes: 4 });
    if (typeof picked === 'string') toast({ text: t('Ln_BadPicture'), bad: true });
    else if (picked) upload.mutate(picked);
  };
  return (
    <Section title={t('Ln_Picture', map.name)}>
      <Txt size="small" tone="muted">
        {t(ready ? 'Ln_ReadyPicture' : map.gamePicture ? 'Ln_OwnPicture' : 'Ln_PictureHelp')}
      </Txt>
      <Button icon="picture" busy={upload.isPending} onPress={() => void pick()}>
        {t(
          upload.isPending
            ? 'Ln_Uploading'
            : ready
              ? 'Ln_AddOwn'
              : map.imageUrl
                ? 'Ln_ReplacePicture'
                : 'Ln_AddPicture',
        )}
      </Button>
      {map.ownPicture &&
        (map.gamePicture ? (
          <Button kind="primary" onPress={() => setAsking(true)}>
            {t('Ln_UseReady')}
          </Button>
        ) : (
          <Button icon="bin" kind="danger" onPress={() => setAsking(true)}>
            {t('Ln_Remove')}
          </Button>
        ))}
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={t(map.gamePicture ? 'Ln_UseReadyTitle' : 'Ln_RemovePictureTitle')}
        body={t(map.gamePicture ? 'Ln_UseReadyBody' : 'Ln_RemovePictureBody')}
        action={t(map.gamePicture ? 'Ln_UseReady' : 'Ln_Remove')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </Section>
  );
}
