import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { type MemberCard, type MemberCardChoices, removeMyCardPicture, saveMyCard } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { Toggle } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Dressed } from '@/looks/Dressed';
import { Field, inputClass, Loaded, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { BackgroundPicker, type Chosen, sendBackground } from './BackgroundPicker';
import { CardView } from './CardView';
import { asSeen, cardColors, cardPicture, colorValue, has, maxAbout, partIcons, parts, plain } from './card';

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
    refresh: [['cards']],
    show: (_, set) => set(queries.card(session.userId), (card) => ({ ...card, mine: now })),
  });
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('Card_Mine')}
      description={t('Card_Lead')}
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
  const { server } = useServer();
  const about = now.about ?? '';
  const seen = asSeen(card, now);
  const saved = cardPicture(server.id, { ...card, banner: null });
  const banner = card.rules?.discordBanner;
  return (
    <div className="space-y-6">
      <section aria-label={t('Card_Preview')}>
        <p aria-hidden="true" className="mb-2 text-caption text-text-subtle">
          {t('Card_Preview')}
        </p>
        <Dressed
          id={card.userId}
          className="mx-auto max-w-80 overflow-hidden rounded-card border border-border-strong bg-surface pb-4 shadow-float"
        >
          <CardView
            card={seen}
            still
            picture={
              !picture || seen.banner
                ? undefined
                : picture === 'removed'
                  ? null
                  : { src: picture.url, place: now.place }
            }
          />
        </Dressed>
      </section>
      <Field label={t('Card_About')} hint={t('Card_Left', maxAbout - about.length)}>
        <input
          value={about}
          maxLength={maxAbout}
          placeholder={t('Card_AboutExample')}
          onChange={(event) => onChange({ ...now, about: event.target.value || null })}
          className={inputClass}
        />
      </Field>
      {card.rules && !seen.banner && (
        <BackgroundPicker
          rules={card.rules}
          saved={saved}
          chosen={picture}
          place={now.place ?? null}
          onChoose={(chosen) => {
            onPicture(chosen);
            // Another picture starts from its middle, and the old one from where it was.
            onChange({ ...now, place: chosen ? null : (card.mine?.place ?? null) });
          }}
          onPlace={(place) => onChange({ ...now, place })}
        />
      )}
      <div className="rounded-card border border-border bg-bg px-3">
        <Toggle
          label={t('Card_Banner')}
          hint={t(banner ? 'Card_BannerHint' : 'Card_NoBanner')}
          checked={!!now.discordBanner && !!banner}
          disabled={!banner}
          onChange={(discordBanner) => onChange({ ...now, discordBanner })}
        />
      </div>
      <div>
        <p aria-hidden="true" className="mb-1.5 text-small font-medium">
          {t('Card_Where')}
        </p>
        <Segments
          label={t('Card_Where')}
          value={now.full ? 'full' : 'top'}
          options={(['top', 'full'] as const).map((value) => ({ value, label: t(`Card_Where_${value}`) }))}
          onChange={(value) => onChange({ ...now, full: value === 'full' })}
          fill
        />
      </div>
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
