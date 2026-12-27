import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import type { Lineup, LineupMap, MapZone } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card } from '@/components/ui';
import { Toggle } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty, inputClass, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { zoneLooks } from '../names';
import { AllShapes, MapBoard, MapShape, ZoneDot } from './MapBoard';
import { RenameSheet } from './RenameSheet';
import { byZone, called, spotAt, zones } from './shapes';

const same = (one: string | null, other: string) => one?.toLocaleLowerCase() === other.toLocaleLowerCase();

/** A map to look at: where places are and what they are called. Nothing can be changed here by accident. */
export function MapLook({ map, lineups }: { map: LineupMap; lineups: Lineup[] }) {
  const t = useText();
  const { server } = useServer();
  const navigate = useNavigate();
  const [zone, setZone] = useState<MapZone | 'all'>('all');
  const [names, setNames] = useState(true);
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<string>();
  const [renaming, setRenaming] = useState(false);
  const board = useRef<HTMLDivElement>(null);
  const spot = map.positions.find(({ name }) => name === chosen);
  const here = (name: string) => lineups.filter((lineup) => lineup.map === map.id && same(lineup.landing, name)).length;
  const from = (name: string) =>
    lineups.filter((lineup) => lineup.map === map.id && lineup.side && same(lineup.throwFrom, name)).length;
  const shown = map.positions.filter((position) => zone === 'all' || position.zone === zone);
  const found = shown.filter((position) => called(position, text));
  const drawn = zones.filter((one) => map.positions.some((position) => position.zone === one));
  const choose = (name: string) => {
    setChosen(name === chosen ? undefined : name);
    // On a phone the list is below the map.
    if (window.innerWidth < 1024) board.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]">
      <div className="min-w-0 space-y-3 lg:sticky lg:top-4">
        {map.imageUrl ? (
          <>
            <div className="mx-auto max-w-3xl">
              <Segments
                label={t('Ln_Parts')}
                value={zone}
                options={[
                  { value: 'all' as const, label: t('Ln_AnyGrenade') },
                  ...drawn.map((value) => ({
                    value,
                    label: (
                      <>
                        <ZoneDot zone={value} />
                        {t(zoneLooks[value][0])}
                      </>
                    ),
                  })),
                ]}
                onChange={(value) => {
                  setZone(value);
                  setChosen(undefined);
                }}
              />
            </div>
            <div ref={board} className="scroll-my-20">
              <MapBoard
                map={map}
                above={<Toggle label={t('Ln_ShowNames')} checked={names} onChange={setNames} />}
                named={names ? shown : spot ? [spot] : []}
                chosen={chosen}
                focus={spot?.shape ?? (zone === 'all' ? undefined : shown.flatMap(({ shape }) => shape))}
                onPress={(point) => {
                  const pressed = spotAt(shown, point) ?? spotAt(map.positions, point);
                  setChosen(pressed?.name === chosen ? undefined : pressed?.name);
                  if (pressed && zone !== 'all' && pressed.zone !== zone) setZone('all');
                }}
              >
                <AllShapes positions={map.positions} look={(one) => (shown.includes(one) ? 'plain' : 'faint')} />
                {spot && <MapShape points={spot.shape} look="chosen" />}
              </MapBoard>
            </div>
            {spot ? (
              <Card role="status" className="page-in mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 p-4">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="flex items-center gap-2 text-heading font-semibold">
                    {spot.zone && <ZoneDot zone={spot.zone} />}
                    {spot.label}
                  </p>
                  <p className="text-small text-text-muted">
                    {[spot.label !== spot.name && spot.name, spot.zone && t(zoneLooks[spot.zone][0])]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {spot.shape.length === 0 && <p className="text-small text-warn">{t('Ln_NoShape')}</p>}
                  {from(spot.name) > 0 && (
                    <p className="text-small text-text-muted">{t('Ln_FromHere', from(spot.name))}</p>
                  )}
                  {here(spot.name) > 0 && (
                    <p className="text-small text-text-muted">{t('Ln_LandsHere', here(spot.name))}</p>
                  )}
                </div>
                <Button onClick={() => setRenaming(true)}>
                  <Icon name="pencil" />
                  {t('Ln_Rename')}
                </Button>
                {here(spot.name) + from(spot.name) > 0 && (
                  <Button
                    onClick={() =>
                      void navigate({
                        to: '/servers/$serverId/games/{-$game}/{-$tab}',
                        params: { serverId: server.id, game: 'cs2', tab: 'lineups' },
                        search: { map: map.id, spot: spot.name },
                      })
                    }
                  >
                    <Icon name="lineup" />
                    {t('Ln_SeeLineups')}
                  </Button>
                )}
              </Card>
            ) : (
              <p className="mx-auto max-w-3xl text-small text-text-muted">{t('Ln_LookHint')}</p>
            )}
          </>
        ) : (
          <Empty title={t('Ln_NoPicture')} body={t('Ln_NoPictureBody')} />
        )}
      </div>
      <div className="min-w-0 space-y-3">
        <input
          type="search"
          aria-label={t('Ln_FindSpot')}
          placeholder={t('Ln_FindSpot')}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className={inputClass}
        />
        {byZone(found).map(({ zone: part, positions }) => (
          <section key={part ?? 'none'} className="space-y-1">
            <h3 className="flex items-center gap-2 pt-1 text-small font-semibold">
              {part && <ZoneDot zone={part} />}
              {t(part ? zoneLooks[part][0] : 'Ln_NoZone')}
              <span className="font-normal text-text-subtle">{positions.length}</span>
            </h3>
            <ul className="grid grid-cols-2 gap-1.5">
              {positions.map(({ name, label, shape }) => (
                <li key={name} className="min-w-0">
                  <button
                    type="button"
                    aria-pressed={name === chosen}
                    title={name}
                    onClick={() => choose(name)}
                    className={cn(
                      'flex min-h-10 w-full items-center gap-2 rounded-control border border-border px-2.5 py-1 text-left text-small font-medium transition-colors duration-120 hover:border-border-hover hover:bg-hover aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset',
                      shape.length === 0 && 'text-text-subtle',
                    )}
                  >
                    <span className="min-w-0 flex-1 break-words">{label}</span>
                    {here(name) > 0 && <Badge>{here(name)}</Badge>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {found.length === 0 && <p className="text-text-muted">{t('Ln_NoSpot')}</p>}
      </div>
      {renaming && spot && (
        <RenameSheet
          map={map.id}
          position={spot}
          close={(name) => {
            setRenaming(false);
            if (name) setChosen(name);
          }}
        />
      )}
    </div>
  );
}
