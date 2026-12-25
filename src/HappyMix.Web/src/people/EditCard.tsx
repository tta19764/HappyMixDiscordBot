import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  type BackgroundsPage,
  type MemberCard,
  type MemberCardChoices,
  type MemberCardLayout,
  removeMyCardPicture,
  saveMyCard,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { Toggle } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Dressed } from '@/looks/Dressed';
import { Field, inputClass, Loaded, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { MovingPicture } from './Backdrop';
import { BackgroundPicker, type Chosen, sendBackground } from './BackgroundPicker';
import { CardView } from './CardView';
import { asSeen, cardColors, cardPicture, colorValue, has, maxAbout, partIcons, parts, plain, sceneSrc } from './card';
import { fromOlder, layoutFor, type Shape, suggest, withLayout } from './layout';
import { lookAt } from './lookAt';
import { PictureTool, Placing } from './PictureTool';
import { ProfileHead } from './ProfileHead';

/** What one's own mini profile shows, with the result right above the choices. */
export default function EditCard({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useText();
  const { server, session, queries } = useServer();
  const query = useQuery({ ...queries.card(session.userId), enabled: open });
  const [choices, setChoices] = useState<MemberCardChoices>();
  // Opening starts from what is saved.
  useEffect(() => {
    if (open) return;
    setChoices(undefined);
    setPicture(undefined);
  }, [open]);
  const [picture, setPicture] = useState<Chosen>();
  useEffect(() => {
    if (picture && picture !== 'removed') return () => URL.revokeObjectURL(picture.url);
  }, [picture]);
  const now = choices ?? query.data?.mine ?? plain;
  const save = useChange({
    send: async () => {
      const path = { guildId: server.id };
      if (picture === 'removed') await removeMyCardPicture({ path, throwOnError: true });
      else if (picture) await sendBackground(server.id, picture.file);
      if (choices) await saveMyCard({ path, body: now, throwOnError: true });
    },
    done: 'Card_Saved',
    after: () => onOpenChange(false),
    refresh: [['cards'], ['members', 'all']],
    show: (_, set) => set(queries.card(session.userId), (card) => ({ ...card, mine: now })),
  });
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('Card_Mine')}
      description={t('Card_Lead')}
      wide
      footer={
        <div className="flex gap-2">
          <Button
            variant="primary"
            busy={save.isPending}
            disabled={!(choices || picture)}
            onClick={() => save.mutate()}
            className="flex-1"
          >
            {t('Plan_Save')}
          </Button>
          <Button onClick={() => onOpenChange(false)} className="flex-1">
            {t('Cancel')}
          </Button>
        </div>
      }
    >
      <Loaded query={query}>
        {(card) => <Choices card={card} now={now} onChange={setChoices} picture={picture} onPicture={setPicture} />}
      </Loaded>
    </Sheet>
  );
}

function Choices({
  card,
  now,
  onChange,
  picture,
  onPicture,
}: {
  card: MemberCard;
  now: MemberCardChoices;
  picture: Chosen | undefined;
  onPicture: (picture: Chosen | undefined) => void;
  onChange: (choices: MemberCardChoices) => void;
}) {
  const t = useText();
  const { server, queries } = useServer();
  const [shape, setShape] = useState<Shape>('mini');
  const about = now.about ?? '';
  const seen = asSeen(card, now);
  const { data: backgrounds } = useQuery(queries.backgrounds);
  const saved = cardPicture(server.id, { ...card, banner: null, scene: null });
  const banner = card.rules?.discordBanner;
  const ready = !!(seen.banner || seen.scene);
  const unsaved = !picture || ready ? undefined : picture === 'removed' ? null : { src: picture.url, place: now.place };
  const shown = unsaved === undefined ? cardPicture(server.id, seen) : unsaved;
  const { data: looked } = useQuery({
    queryKey: ['picture', shown?.src],
    queryFn: () => lookAt(shown?.src ?? ''),
    enabled: !!shown,
    staleTime: Number.POSITIVE_INFINITY,
  });
  // Choices from before there were layouts go on from the same part of the picture.
  const mini = seen.layout ?? fromOlder({ full: seen.full, place: ready ? null : seen.place }, looked);
  const layout = layoutFor({ ...seen, layout: mini }, shape) ?? mini;
  const place = (next: MemberCardLayout) => onChange(withLayout(now, shape, next, mini));
  const show = shown ? shape : 'mini';
  return (
    <div className={cn('grid gap-6', show === 'mini' && 'md:grid-cols-[20rem_1fr] md:items-start md:gap-8')}>
      <section aria-label={t('Card_Preview')} className={cn('min-w-0', show === 'mini' && 'md:sticky md:top-0')}>
        <p aria-hidden="true" className="mb-2 text-caption text-text-subtle">
          {t('Card_Preview')}
        </p>
        {shown && (
          <Segments
            label={t('Card_Preview')}
            value={shape}
            options={(['mini', 'wide'] as const).map((value) => ({ value, label: t(`Card_Shape_${value}`) }))}
            onChange={setShape}
            fill
            className="mb-3 md:max-w-80"
          />
        )}
        <div
          className={cn(
            'relative isolate mx-auto overflow-hidden rounded-card border border-border-strong bg-surface shadow-float',
            // Smaller on a phone: a finger beside it still scrolls the page.
            show === 'mini' && 'max-w-80 max-md:[zoom:0.72]',
          )}
        >
          {show === 'mini' ? (
            <Dressed id={card.userId} className="pb-4">
              <CardView card={seen} still picture={unsaved} />
            </Dressed>
          ) : (
            <ProfileHead card={seen} picture={unsaved} heading="p" />
          )}
          {shown && <Placing layout={layout} picture={looked} onChange={place} />}
        </div>
      </section>
      <div className="min-w-0 space-y-6">
        {card.rules && !ready && (
          <BackgroundPicker
            rules={card.rules}
            saved={saved}
            chosen={picture}
            onChoose={(chosen, looked) => {
              onPicture(chosen);
              if (looked) {
                const next = suggest(looked.point, looked, now.layout);
                onChange({ ...withLayout(now, 'mini', next, next), wide: null });
              } else {
                // The old one comes back as it was, and without a picture there is nothing to place.
                const { full, place, layout, wide } = (!chosen && card.mine) || { ...plain, full: now.full };
                onChange({ ...now, full, place, layout, wide });
              }
            }}
          />
        )}
        {shown && (
          <PictureTool
            card={seen}
            picture={shown}
            shape={shape}
            layout={layout}
            onChange={place}
            onPlace={
              looked && !seen.banner
                ? () => place({ ...suggest(looked.point, looked, layout), rest: layout.rest })
                : undefined
            }
            onFollow={shape === 'wide' && now.wide ? () => onChange({ ...now, wide: null }) : undefined}
          />
        )}
        {!!backgrounds?.own.length && (
          <SceneRadios
            page={backgrounds}
            value={now.scene ?? null}
            onChange={(scene) => onChange({ ...now, scene, ...(scene && { discordBanner: false }) })}
          />
        )}
        <div className="rounded-card border border-border bg-bg px-3">
          <Toggle
            label={t('Card_Banner')}
            hint={t(banner ? 'Card_BannerHint' : 'Card_NoBanner')}
            checked={!!now.discordBanner && !!banner}
            disabled={!banner}
            onChange={(discordBanner) => onChange({ ...now, discordBanner, ...(discordBanner && { scene: null }) })}
          />
        </div>
        {!shown && (
          <div>
            <p aria-hidden="true" className="mb-1.5 text-small font-medium">
              {t('Card_Where')}
            </p>
            <Segments
              label={t('Card_Where')}
              value={now.full ? 'full' : 'top'}
              options={(['top', 'full'] as const).map((value) => ({ value, label: t(`Card_Where_${value}`) }))}
              onChange={(value) => onChange({ ...now, full: value === 'full', layout: null, wide: null })}
              fill
            />
          </div>
        )}
        <Field label={t('Card_About')} hint={t('Card_Left', maxAbout - about.length)}>
          <input
            value={about}
            maxLength={maxAbout}
            placeholder={t('Card_AboutExample')}
            onChange={(event) => onChange({ ...now, about: event.target.value || null })}
            className={inputClass}
          />
        </Field>
        <Colors
          label={t('Card_Color')}
          none={t('Card_ColorAuto')}
          value={now.color}
          id={card.userId}
          onChange={(color) => onChange({ ...now, color })}
        />
        <Colors
          label={t('Card_Color2')}
          hint={t('Card_Color2Hint')}
          none={t('Card_ColorNone')}
          value={now.color2 ?? null}
          onChange={(color2) => onChange({ ...now, color2 })}
        />
        <fieldset>
          <legend className="text-small font-medium">{t('Card_Shows')}</legend>
          <p className="mt-0.5 mb-2 text-caption text-text-subtle">{t('Card_ShowsHint')}</p>
          <ul className="space-y-2">
            {parts.map((part) => (
              <li key={part} className="flex items-center gap-3 rounded-card border border-border bg-bg px-3">
                <Icon name={partIcons[part]} className="text-text-muted" />
                <div className="min-w-0 flex-1">
                  <Toggle
                    label={t(`Card_${part}`)}
                    hint={!has(card, part) && t('Card_Nothing')}
                    checked={!now.hidden.includes(part)}
                    onChange={(on) =>
                      onChange({
                        ...now,
                        hidden: on ? now.hidden.filter((item) => item !== part) : [...now.hidden, part],
                      })
                    }
                  />
                </div>
              </li>
            ))}
          </ul>
        </fieldset>
      </div>
    </div>
  );
}

/** Backgrounds that the server's administrators added. */
function SceneRadios({
  page,
  value,
  onChange,
}: {
  page: BackgroundsPage;
  value: string | null;
  onChange: (scene: string | null) => void;
}) {
  const t = useText();
  const { server } = useServer();
  const items = [{ id: null, name: t('Scene_none') }, ...page.own];
  return (
    <fieldset className="min-w-0">
      <legend className="font-medium">{t('Scene_Title')}</legend>
      <p className="mb-3 text-small text-text-subtle">{t('Scene_Hint')}</p>
      <div className="grid grid-cols-2 gap-2.5">
        {items.map(({ id, name }) => (
          <label
            key={id ?? 'none'}
            className="relative cursor-pointer overflow-hidden rounded-control border border-border bg-surface transition-colors duration-120 hover:border-border-hover has-checked:border-brand has-checked:ring-1 has-checked:ring-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
          >
            <input
              type="radio"
              name="scene"
              checked={value === id}
              onChange={() => onChange(id)}
              aria-label={name}
              className="absolute inset-0 z-1 cursor-pointer opacity-0"
            />
            <span aria-hidden="true" className="grid aspect-2/1 place-items-center bg-surface-2 text-text-subtle">
              {id ? <MovingPicture src={sceneSrc(server.id, id)} /> : <Icon name="close" />}
            </span>
            <span aria-hidden="true" className="block truncate px-2.5 py-1.5 text-small font-medium">
              {name}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const swatch = cn(
  'relative grid h-10 cursor-pointer place-items-center rounded-control text-bg max-md:h-11',
  'has-checked:ring-2 has-checked:ring-text has-checked:ring-offset-2 has-checked:ring-offset-surface',
  'has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-brand',
);

/** The ready colors, none, and any other one. */
function Colors({
  label,
  hint,
  none,
  value,
  id,
  onChange,
}: {
  label: string;
  hint?: string;
  none: string;
  value: string | null;
  /** Whose own color "none" stands for. */
  id?: string;
  onChange: (color: string | null) => void;
}) {
  const t = useText();
  const own = value?.startsWith('#') ? value : undefined;
  return (
    <fieldset>
      <legend className="text-small font-medium">{label}</legend>
      {hint && <p className="mt-0.5 text-caption text-text-subtle">{hint}</p>}
      <div className="mt-1.5 grid grid-cols-4 gap-2 md:grid-cols-8">
        {[null, ...cardColors].map((color) => {
          const name = color ? t(`Card_Color_${color}`) : none;
          return (
            <label
              key={color ?? 'none'}
              title={name}
              className={cn(swatch, !color && !id && 'border border-border-strong text-text-muted')}
              style={color || id ? { background: colorValue(color, id ?? '') } : undefined}
            >
              <input
                type="radio"
                name={label}
                checked={value === color}
                onChange={() => onChange(color)}
                aria-label={name}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
              {!color && <Icon name={id ? 'refresh' : 'close'} />}
            </label>
          );
        })}
        <label
          title={t('Card_ColorOwn')}
          className={cn(swatch, own ? 'ring-2 ring-text ring-offset-2 ring-offset-surface' : 'text-white')}
          style={{
            background:
              own ??
              'conic-gradient(var(--hm-c-sky), var(--hm-c-violet), var(--hm-c-pink), var(--hm-c-coral), var(--hm-c-amber), var(--hm-c-mint), var(--hm-c-sky))',
          }}
        >
          <input
            type="color"
            value={own ?? '#7c6cf0'}
            onChange={(event) => onChange(event.target.value)}
            aria-label={`${label}: ${t('Card_ColorOwn')}`}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
          <Icon name="pencil" className="drop-shadow-[0_1px_1px_rgb(0_0_0/0.6)]" />
        </label>
      </div>
    </fieldset>
  );
}
