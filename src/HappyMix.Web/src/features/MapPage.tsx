import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useRef, useState } from 'react';
import type { MapLayout, PhasmoMap } from '@/api/generated';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { BackLink, inputClass, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { SourceLink } from './Ghosts';
import { cursedItems, difficultyNames } from './names';
import { markColor, PlanView } from './PlanView';
import {
  allMarks,
  contentsOf,
  counted,
  floorName,
  floorsOf,
  hasStairs,
  layoutNames,
  type MarkKind,
  mainFloor,
  markKinds,
  roomsOf,
  totals,
  traitsOf,
  wayOf,
} from './plan';
import { kindOf, kindsIn, roomKinds } from './rooms';
import { KindSign, Legend, MapTags, Sign } from './Signs';

/** Everything known about one map: its plan to look around, and where things are. */
export function MapPage({ map, part }: { map: PhasmoMap; part: string | undefined }) {
  const t = useText();
  const { server } = useServer();
  const navigate = useNavigate();
  const layout = map.layouts.find(({ id }) => id === part) ?? map.layouts[0];
  if (!layout) return null;
  return (
    <div className="page-in space-y-5">
      <div>
        <BackLink href={`/app/servers/${server.id}/games/phasmophobia/maps`}>{t('Ph_AllMaps')}</BackLink>
        <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-2">
          <h2 className="text-[1.375rem]/7 font-semibold">{map.name}</h2>
          <MapTags map={map} layout={layout} />
        </div>
      </div>
      {map.layouts.length > 1 && (
        <select
          aria-label={t('Ph_Layout')}
          value={layout.id}
          onChange={(event) =>
            void navigate({
              to: '/servers/$serverId/games/{-$game}/{-$tab}',
              params: { serverId: server.id, game: 'phasmophobia', tab: 'maps' },
              search: { map: map.id, part: event.target.value === 'full' ? undefined : event.target.value },
              replace: true,
              resetScroll: false,
            })
          }
          className={cn(inputClass, 'sm:max-w-96')}
        >
          {map.layouts.map(({ id }) => (
            <option key={id} value={id}>
              {t(layoutNames[id] ?? 'Ph_Layout')}
            </option>
          ))}
        </select>
      )}
      <Chosen key={layout.id} map={map} layout={layout} />
    </div>
  );
}

function Chosen({ map, layout }: { map: PhasmoMap; layout: MapLayout }) {
  const t = useText();
  const top = useRef<HTMLDivElement>(null);
  const floors = floorsOf(map, layout);
  const [level, setLevel] = useState(() => {
    const main = mainFloor(map, layout);
    return main ? floors.indexOf(floors.find((plan) => plan === main) ?? main) : 0;
  });
  const [room, setRoom] = useState<string>();
  const [shown, setShown] = useState<MarkKind[]>(allMarks);
  const [shade, setShade] = useState(false);
  const floor = floors[level] ?? floors[0];
  if (!floor) return null;
  const count = totals(layout);
  const name = (plan: typeof floor) => t(...floorName(plan));
  /** From a list under the plan: its floor opens and the page goes back up to the plan. */
  const show = (wanted: string) => {
    if (!roomsOf(floor, layout).includes(wanted))
      setLevel(
        Math.max(
          0,
          floors.findIndex((plan) => roomsOf(plan, layout).includes(wanted)),
        ),
      );
    setRoom(wanted);
    top.current?.scrollIntoView({ block: 'start' });
  };
  const facts: [TextKey, number, IconName][] = [
    ['Ph_Rooms', layout.roomCount, 'rooms'],
    ['Ph_Floors', layout.floors, 'floors'],
    ['Ph_Exits', layout.exits.length, 'door'],
    ['Ph_Cameras', layout.cameras, 'monitor'],
    ['Ph_Lights', layout.lightLimit ?? 0, 'sun'],
    ['Ph_Unlock', map.unlockLevel || 1, 'star'],
  ];
  return (
    <div className="page-in space-y-5">
      <dl className="grid auto-rows-fr grid-cols-3 gap-2 md:gap-3 xl:grid-cols-6">
        {facts.map(([label, value, icon]) => (
          <div
            key={label}
            className="flex flex-col rounded-card border border-border bg-surface px-3 py-2.5 md:px-4 md:py-3"
          >
            <dt className="flex-1 text-caption text-text-subtle md:text-small">{t(label)}</dt>
            <dd className="flex items-center gap-2 text-heading font-semibold">
              <Icon name={icon} className="text-text-subtle" />
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <div ref={top} className="scroll-mt-18 md:scroll-mt-4">
        <Block title={t('Ph_Plan')}>
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
            <div className="min-w-0">
              <PlanView
                key={level}
                floor={floor}
                layout={layout}
                way={wayOf(map, floor)}
                label={`${map.name}: ${name(floor)}`}
                shown={shown}
                shade={shade}
                chosen={room}
                choose={setRoom}
              >
                {floors.length > 5 ? (
                  <select
                    aria-label={t('Ph_Floors')}
                    value={level}
                    onChange={(event) => {
                      setLevel(Number(event.target.value));
                      setRoom(undefined);
                    }}
                    className={cn(inputClass, 'sm:max-w-60')}
                  >
                    {floors.map((plan, index) => (
                      <option key={name(plan)} value={index}>
                        {name(plan)}: {roomsOf(plan, layout).join(', ')}
                      </option>
                    ))}
                  </select>
                ) : (
                  floors.length > 1 && (
                    <Segments
                      label={t('Ph_Floors')}
                      value={String(level)}
                      options={floors.map((plan, index) => ({ value: String(index), label: name(plan) }))}
                      onChange={(value) => {
                        setLevel(Number(value));
                        setRoom(undefined);
                      }}
                    />
                  )
                )}
              </PlanView>
              <Legend
                kinds={kindsIn(roomsOf(floor, layout))}
                stairs={hasStairs(floor, layout) ? wayOf(map, floor) : undefined}
                className="mt-3"
              />
              <p className="mt-3 text-caption text-text-subtle">{t('Ph_PlanHelp')}</p>
            </div>
            <div className="space-y-4">
              <select
                aria-label={t('Ph_Room')}
                value={room ?? ''}
                onChange={(event) => setRoom(event.target.value || undefined)}
                className={inputClass}
              >
                <option value="">{t('Ph_ChooseRoom')}</option>
                {kindsIn(roomsOf(floor, layout)).map((kind) => (
                  <optgroup key={kind} label={t(roomKinds[kind].label)}>
                    {roomsOf(floor, layout)
                      .filter((item) => kindOf(item) === kind)
                      .map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                  </optgroup>
                ))}
              </select>
              {room && <RoomFacts map={map} layout={layout} room={room} />}
              <fieldset aria-label={t('Ph_Show')}>
                <legend className="mb-2 text-small font-medium text-text-subtle">{t('Ph_Show')}</legend>
                <div className="grid gap-1.5 sm:max-xl:grid-cols-2">
                  {allMarks.map((kind) => (
                    <Toggle
                      key={kind}
                      on={shown.includes(kind)}
                      flip={() => setShown(allMarks.filter((item) => shown.includes(item) !== (item === kind)))}
                      aside={count[kind]}
                    >
                      <Sign solid icon={markKinds[kind].icon} color={markColor(kind)} className="size-6" />
                      {t(markKinds[kind].label)}
                    </Toggle>
                  ))}
                  {layout.noGhost.length > 0 && (
                    <Toggle on={shade} flip={() => setShade(!shade)} aside={layout.noGhost.length}>
                      <Sign icon="ghost" color="text-text-subtle" className="size-6" />
                      {t('Ph_NeverGhost')}
                    </Toggle>
                  )}
                </div>
              </fieldset>
            </div>
          </div>
        </Block>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Block title={t('Ph_Cursed')}>
          <p className="mb-2 text-small text-text-muted">{t('Ph_CursedHelp')}</p>
          <ul className="divide-y divide-border">
            {layout.cursed.map(({ item, room: where, place }) => (
              <Row
                key={item}
                title={t(cursedItems[item] ?? 'Ph_Cursed')}
                detail={place}
                room={where}
                show={() => show(where)}
              />
            ))}
          </ul>
        </Block>
        <div className="space-y-5">
          <Block title={t('Ph_FuseBox')}>
            <p className="mb-2 text-small text-text-muted">{t('Ph_FuseBoxHelp')}</p>
            <ul className="divide-y divide-border">
              {layout.fuseBoxes.map(({ room: where, place }) => (
                <Row key={`${where} ${place}`} title={where} detail={place} room={where} show={() => show(where)} />
              ))}
            </ul>
          </Block>
          <Block title={t('Ph_Exits')}>
            <ul className="divide-y divide-border">
              {counted(layout.exits).map(({ room: where, count: times }) => (
                <Row
                  key={where}
                  title={times > 1 ? `${where} ×${times}` : where}
                  room={where}
                  show={() => show(where)}
                />
              ))}
            </ul>
          </Block>
        </div>
      </div>
      <Block title={t('Ph_Hiding')}>
        <ul className="grid gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
          {counted(layout.hiding).map(({ room: where, count: times }) => (
            <Row
              key={where}
              title={times > 1 ? `${where} ×${times}` : where}
              room={where}
              show={() => show(where)}
              className="border-b border-border"
            />
          ))}
        </ul>
      </Block>
      <Block title={t('Ph_ByDifficulty')}>
        <ByDifficulty layout={layout} />
      </Block>
      {map.tips.length > 0 && (
        <Block title={t('Ph_Tips')}>
          <ul className="list-disc space-y-1.5 pl-5 text-text-muted">
            {map.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </Block>
      )}
      <div>
        <p className="mb-2 text-small text-text-subtle">{t('Ph_MapSource')}</p>
        <SourceLink url={map.source} />
      </div>
    </div>
  );
}

const Toggle = ({
  on,
  flip,
  aside,
  children,
}: {
  on: boolean;
  flip: () => void;
  aside: number;
  children: ReactNode;
}) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={flip}
    className="flex min-h-10 w-full items-center gap-2.5 rounded-control border border-border px-3 text-left text-small font-medium text-text-muted transition-colors duration-120 hover:border-border-hover aria-pressed:border-border-strong aria-pressed:bg-surface-2 aria-pressed:text-text max-md:min-h-11 [&:not([aria-pressed=true])>span:first-child]:opacity-40"
  >
    {children}
    <span className="ml-auto text-text-subtle">{aside}</span>
  </button>
);

/** A thing with its place; pressing it shows the room on the plan. */
function Row({
  title,
  detail,
  room,
  show,
  className,
}: {
  title: string;
  detail?: string | null;
  room: string;
  show: () => void;
  className?: string;
}) {
  const t = useText();
  return (
    <li className={className}>
      <button
        type="button"
        onClick={show}
        title={`${t('Ph_Room')}: ${room}`}
        className="icon-host -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-control px-2 py-1.5 text-left transition-colors duration-120 hover:bg-hover"
      >
        <KindSign kind={kindOf(room)} />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{title}</span>
          {detail && <span className="block text-small text-text-muted">{detail}</span>}
        </span>
        <Icon name="map" className="size-4.5 text-text-subtle" />
      </button>
    </li>
  );
}

function RoomFacts({ map, layout, room }: { map: PhasmoMap; layout: MapLayout; room: string }) {
  const t = useText();
  const { fuse, exit, hiding, cursed } = contentsOf(layout, room);
  const traits = traitsOf(map, layout, room);
  const things: [MarkKind, string, string?][] = [
    ...(exit > 0 ? [['exit', t('Ph_Room_Exit')] as [MarkKind, string]] : []),
    ...fuse.map(({ place }): [MarkKind, string, string?] => ['fuse', t('Ph_Room_Fuse'), place ?? undefined]),
    ...(hiding > 0 ? [['hiding', t('Ph_Room_Hiding', hiding)] as [MarkKind, string]] : []),
    ...cursed.map(({ item, place }): [MarkKind, string, string?] => [
      'cursed',
      t(cursedItems[item] ?? 'Ph_Cursed'),
      place,
    ]),
  ];
  return (
    <section aria-label={room} aria-live="polite" className="rounded-control border border-brand p-3">
      <div className="mb-3 flex items-center gap-2.5">
        <KindSign kind={kindOf(room)} className="size-9" />
        <div className="min-w-0">
          <h3 className="font-semibold">{room}</h3>
          <p className="text-caption text-text-muted">{t(roomKinds[kindOf(room)].label)}</p>
        </div>
      </div>
      {things.length === 0 && traits.length === 0 && (
        <p className="text-small text-text-muted">{t('Ph_Room_Nothing')}</p>
      )}
      <ul className="space-y-2 text-small">
        {things.map(([kind, title, detail]) => (
          <li key={`${title} ${detail}`} className="flex gap-2.5">
            <Sign solid icon={markKinds[kind].icon} color={markColor(kind)} className="size-6" />
            <span className="min-w-0">
              {title}
              {detail && <span className="block text-text-muted">{detail}</span>}
            </span>
          </li>
        ))}
      </ul>
      {traits.length > 0 && (
        <ul
          className={cn(
            'list-disc space-y-1 pl-5 text-small text-text-muted',
            things.length > 0 && 'mt-2.5 border-t border-border pt-2.5',
          )}
        >
          {traits.map((trait) => (
            <li key={trait}>{t(trait)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ByDifficulty({ layout }: { layout: MapLayout }) {
  const t = useText();
  const levels: TextKey[][] = [
    ['Ph_Diff_amateur'],
    ['Ph_Diff_intermediate'],
    ['Ph_Diff_professional'],
    [difficultyNames.nightmare ?? 'Ph_Diff_nightmare', 'Ph_Diff_insanity'],
  ];
  const heads = [t('Ph_OpenFor', '1–2'), t('Ph_OpenFor', '3'), t('Ph_OpenFor', '4'), t('Ph_Doors')];
  return (
    <table className="w-full table-fixed text-small">
      <thead>
        <tr className="text-left align-bottom text-caption text-text-subtle">
          <th scope="col" className="w-[30%] pr-2 pb-2 font-medium">
            {t('Ph_Difficulty')}
          </th>
          {heads.map((head) => (
            <th key={head} scope="col" className="pr-2 pb-2 font-medium wrap-break-word hyphens-auto">
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {levels.map((names, index) => (
          <tr key={names[0]} className="border-t border-border">
            <th scope="row" className="py-2 pr-2 text-left font-medium">
              {names.map((name) => t(name)).join(', ')}
            </th>
            {[...(layout.hidingOpen[index] ?? []), index === 0 ? 0 : layout.doorsOpen[index - 1]].map(
              (value, column) => (
                <td key={heads[column]} className="py-2 pr-2 text-heading font-semibold">
                  {value}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
