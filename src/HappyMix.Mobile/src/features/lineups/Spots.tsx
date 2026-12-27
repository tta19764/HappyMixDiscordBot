import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Polyline } from 'react-native-svg';
import {
  type Lineup,
  type LineupMap,
  type LineupPosition,
  removeLineupPosition,
  type ShapePoint,
  saveLineupPosition,
} from '@/api/generated';
import { byZone, called, mostPoints, polygon, rectangle, spotAt } from '@/features/lineups/shapes';
import { zoneLooks } from '@/features/names';
import { useChange } from '../../changes';
import { useServer, useText } from '../../server';
import { Badge, Button, Confirm, Empty, Input, Rows, Section, Toggle, Txt } from '../../ui';
import { parts } from './Lineups';
import { AllShapes, At, MapBoard, MapShape, thicker, ZoneDot } from './MapBoard';
import { MapLook } from './MapLook';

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
export function Spots(props: { map: LineupMap; lineups: Lineup[]; onLineups: (spot: string) => void }) {
  const t = useText();
  const [editing, setEditing] = useState(false);
  return (
    <>
      <Toggle label={t('Ln_EditSpots')} value={editing} onChange={setEditing} />
      {editing ? <EditSpots map={props.map} lineups={props.lineups} /> : <MapLook {...props} />}
    </>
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
  const show = useChange<LineupPosition>({
    parts,
    // Only its name: the ready names and shape come back with it.
    send: ({ name }) =>
      saveLineupPosition({
        path,
        body: { original: null, name, nameUk: null, nameRu: null, shape: [] },
        throwOnError: true,
      }),
    done: () => t('Ln_SpotSaved'),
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
  const few = !!draft && draft.shape.length > 0 && draft.shape.length < 3;
  return (
    <>
      {map.imageUrl ? (
        <>
          <MapBoard
            map={map}
            onPress={(point) => {
              const spot = spotAt(map.positions, point);
              if (spot) setDraft(draftOf(spot));
            }}
            onDraw={draft && draw}
            named={others}
            faded={!!draft}
            focus={open?.shape}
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
                    strokeWidth={2 * thicker}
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
        <Empty title={t('Ln_NoPicture')} body={t('Ln_NoPictureBody')} />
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
          <Input label={t('Ln_FindSpot')} value={text} onChangeText={setText} />
          {hidden.length > 0 && (
            <View style={{ gap: 8 }}>
              <Txt bold>{`${t('Ln_Hidden')} (${hidden.length})`}</Txt>
              <Rows>
                {hidden.map((position) => (
                  <View
                    key={position.name}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, padding: 8 }}
                  >
                    <View style={{ flex: 1 }}>
                      <Txt>{position.label}</Txt>
                    </View>
                    <Button
                      busy={show.isPending && show.variables.name === position.name}
                      onPress={() => show.mutate(position)}
                    >
                      {t('Ln_ShowAgain')}
                    </Button>
                  </View>
                ))}
              </Rows>
            </View>
          )}
          {found.length + hidden.length === 0 ? (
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
