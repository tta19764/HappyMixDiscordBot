import { Dialog } from '@base-ui/react/dialog';
import { useState } from 'react';
import type { MapEntry, MapPicture } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { IconButton } from '@/components/ui';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { inputClass } from '@/plan/parts';
import { difficultyNames } from './Finder';
import { SourceLink } from './Ghosts';

const sizes: Record<string, TextKey> = { small: 'Ph_Small', medium: 'Ph_Medium', large: 'Ph_Large' };
const items: Record<string, TextKey> = {
  mirror: 'Ph_Cursed_mirror',
  musicbox: 'Ph_Cursed_musicbox',
  ouija: 'Ph_Cursed_ouija',
  circle: 'Ph_Cursed_circle',
  tarot: 'Ph_Cursed_tarot',
  voodoo: 'Ph_Cursed_voodoo',
  monkeypaw: 'Ph_Cursed_monkeypaw',
};
const difficulties = ['amateur', 'intermediate', 'professional', 'nightmare', 'insanity'];

/** Maps to choose from by size, and everything known about the chosen one. */
export function Maps({ maps }: { maps: MapEntry[] }) {
  const t = useText();
  const [chosen, setChosen] = useState(maps[0]?.id);
  const map = maps.find(({ id }) => id === chosen) ?? maps[0];
  if (!map) return null;
  const groups = Object.keys(sizes)
    .map((size) => ({ size, maps: maps.filter((item) => item.size === size) }))
    .filter((group) => group.maps.length > 0);
  return (
    <div className="page-in grid items-start gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <select
        aria-label={t('Ph_Map')}
        value={map.id}
        onChange={(event) => setChosen(event.target.value)}
        className={cn(inputClass, 'lg:hidden')}
      >
        {groups.map((group) => (
          <optgroup key={group.size} label={t(sizes[group.size] ?? 'Ph_Map')}>
            {group.maps.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <nav aria-label={t('Ph_Maps')} className="space-y-4 max-lg:hidden">
        {groups.map((group) => (
          <div key={group.size}>
            <h2 className="mb-2 text-small font-medium text-text-subtle">{t(sizes[group.size] ?? 'Ph_Map')}</h2>
            <ul className="space-y-1.5">
              {group.maps.map(({ id, name }) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-pressed={id === map.id}
                    onClick={() => setChosen(id)}
                    className="min-h-10 w-full rounded-control border border-border-strong px-3 py-1.5 text-left font-medium transition-colors duration-120 hover:border-border-hover hover:bg-hover aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset"
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <Chosen key={map.id} map={map} />
    </div>
  );
}

function Chosen({ map }: { map: MapEntry }) {
  const t = useText();
  const [open, setOpen] = useState<MapPicture>();
  const named = (item: string) => t(items[item] ?? 'Ph_Cursed');
  const cursed = map.cursed.map((place) => ({
    ...place,
    picture: place.picture && { ...place.picture, label: named(place.item) },
  }));
  const pictures = [
    map.plan && { ...map.plan, label: t('Ph_Plan') },
    ...map.hiding,
    ...cursed.map(({ picture }) => picture),
    map.cursedPicture && { ...map.cursedPicture, label: t('Ph_Cursed') },
  ].filter((picture) => picture !== null);
  const show = (large: string | undefined) => setOpen(pictures.find((picture) => picture.large === large));
  const facts: [TextKey, string | number][] = [
    ['Ph_Size', t(sizes[map.size] ?? 'Ph_Map')],
    ['Ph_Floors', map.floors],
    ['Ph_Rooms', map.rooms],
    ['Ph_Hiding', map.hidingRooms.length],
  ];
  return (
    <div className="page-in min-w-0 space-y-5">
      <h2 className="text-title font-semibold">{map.name}</h2>
      <dl className="grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-card border border-border bg-surface px-4 py-3">
            <dt className="text-small text-text-subtle">{t(label)}</dt>
            <dd className="text-heading font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {map.plan && (
        <Block title={t('Ph_Plan')}>
          <button
            type="button"
            aria-label={t('Ph_OpenPicture', t('Ph_Plan'))}
            onClick={() => show(map.plan?.large)}
            className="block w-full cursor-zoom-in overflow-hidden rounded-control border border-border-strong bg-sunken hover:border-border-hover"
          >
            <img
              src={map.plan.small}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="mx-auto max-h-120 w-full object-contain"
            />
          </button>
        </Block>
      )}
      <Block title={t('Ph_Hiding')}>
        {map.hidingOpen.length > 0 && (
          <div className="mb-4">
            <p className="mb-2 text-small text-text-muted">{t('Ph_HidingOpen')}</p>
            <ul className="grid auto-rows-fr grid-cols-2 gap-2 sm:grid-cols-5">
              {map.hidingOpen.map((count, index) => (
                <li key={difficulties[index]} className="rounded-control border border-border-strong px-3 py-2">
                  <b className="block text-heading font-semibold">{count}</b>
                  <span className="block truncate text-caption text-text-subtle">
                    {t(difficultyNames[difficulties[index] ?? ''] ?? 'Ph_Diff_custom')}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-caption text-text-subtle">{t('Ph_HidingPlayers')}</p>
          </div>
        )}
        {map.hiding.length > 0 ? (
          <Pictures pictures={map.hiding} show={show} />
        ) : (
          <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {map.hidingRooms.map((room) => (
              <li key={room} className="border-b border-border pb-1.5 text-small">
                {room}
              </li>
            ))}
          </ul>
        )}
      </Block>
      <Block title={t('Ph_Cursed')}>
        {cursed.some(({ picture }) => picture) ? (
          <Pictures
            pictures={cursed.flatMap(({ picture, place }) => (picture ? [{ ...picture, detail: place }] : []))}
            show={show}
          />
        ) : (
          map.cursedPicture && (
            <button
              type="button"
              aria-label={t('Ph_OpenPicture', t('Ph_Cursed'))}
              onClick={() => show(map.cursedPicture?.large)}
              className="mb-4 block w-full cursor-zoom-in overflow-hidden rounded-control border border-border-strong bg-sunken hover:border-border-hover"
            >
              <img
                src={map.cursedPicture.small}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="mx-auto max-h-120 w-full object-contain"
              />
            </button>
          )
        )}
        <dl className="space-y-2">
          {cursed
            .filter(({ picture }) => !picture)
            .map(({ item, place }) => (
              <div key={item} className="flex flex-wrap gap-x-4 border-b border-border pb-2 text-small last:border-b-0">
                <dt className="w-40 font-medium">{named(item)}</dt>
                <dd className="min-w-0 flex-1 basis-48 text-text-muted">{place}</dd>
              </div>
            ))}
        </dl>
      </Block>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Block title={t('Ph_FuseBox')}>
          <p className="text-text-muted">{map.fuseBox ?? t('Ph_FuseBoxUnknown')}</p>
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
      </div>
      <div>
        <p className="mb-2 text-small text-text-subtle">{t('Ph_MapSource')}</p>
        <SourceLink url={map.source} />
      </div>
      <Large pictures={pictures} open={open} show={setOpen} />
    </div>
  );
}

function Pictures({ pictures, show }: { pictures: MapPicture[]; show: (large: string) => void }) {
  const t = useText();
  return (
    <ul className="grid auto-rows-fr grid-cols-2 gap-3 xl:grid-cols-3">
      {pictures.map((picture) => (
        <li key={picture.large} className="flex min-w-0">
          <button
            type="button"
            aria-label={t('Ph_OpenPicture', picture.label)}
            onClick={() => show(picture.large)}
            className="flex w-full min-w-0 cursor-zoom-in flex-col overflow-hidden rounded-control border border-border-strong text-left hover:border-border-hover"
          >
            <img
              src={picture.small}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="aspect-video w-full bg-sunken object-cover"
            />
            <span className="px-3 py-2">
              <span className="block text-small font-medium">{picture.label}</span>
              {picture.detail && <span className="block text-caption text-text-subtle">{picture.detail}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** A picture over the page; the arrows, on the screen or the keyboard, go through all of the map's pictures. */
function Large({
  pictures,
  open,
  show,
}: {
  pictures: MapPicture[];
  open: MapPicture | undefined;
  show: (picture: MapPicture | undefined) => void;
}) {
  const t = useText();
  const index = pictures.findIndex((picture) => picture.large === open?.large);
  const before = pictures[index - 1];
  const after = pictures[index + 1];
  return (
    <Dialog.Root open={open !== undefined} onOpenChange={(next) => !next && show(undefined)}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/80 transition-opacity duration-180 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          onKeyDown={(event) => {
            const next = event.key === 'ArrowLeft' ? before : event.key === 'ArrowRight' ? after : undefined;
            if (next) show(next);
          }}
          className="fixed inset-x-0 top-1/2 z-40 mx-auto flex max-h-dvh w-full max-w-6xl -translate-y-1/2 flex-col border border-border-strong bg-surface shadow-float outline-none transition-opacity duration-180 data-ending-style:opacity-0 data-starting-style:opacity-0 md:w-[calc(100%-3rem)] md:rounded-card"
        >
          <header className="flex items-center gap-2 py-2 pr-2 pl-4">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="truncate text-heading font-semibold">{open?.label}</Dialog.Title>
              {open?.detail && <p className="truncate text-small text-text-muted">{open.detail}</p>}
            </div>
            <IconButton
              label={t('Slider_Previous')}
              disabled={!before}
              onClick={() => before && show(before)}
              className="border-border"
            >
              <Icon name="previous" />
            </IconButton>
            <IconButton
              label={t('Slider_Next')}
              disabled={!after}
              onClick={() => after && show(after)}
              className="border-border"
            >
              <Icon name="next" />
            </IconButton>
            <Dialog.Close render={<IconButton label={t('Close')} className="border-border" />}>
              <Icon name="close" />
            </Dialog.Close>
          </header>
          {open && (
            <img
              key={open.large}
              src={open.large}
              alt={open.label}
              referrerPolicy="no-referrer"
              className="max-h-[calc(100dvh-4.5rem)] min-h-60 w-full bg-sunken object-contain"
            />
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
