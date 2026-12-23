import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { type MemberCard, type MemberCardChoices, removeMyCardPicture, saveMyCard } from '@/api/generated';
import { colorOf } from '@/components/Avatar';
import { frames } from '@/components/crop';
import { Icon } from '@/components/Icon';
import { type Picture, PictureCanvas, PicturePicker, upload } from '@/components/PicturePicker';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { Toggle } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Dressed } from '@/looks/Dressed';
import { Field, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { CardView } from './CardView';
import { asSeen, cardColors, cardPicture, colorClass, has, maxAbout, partIcons, parts } from './card';

const plain: MemberCardChoices = { hidden: [], about: null, color: null };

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
  const [picture, setPicture] = useState<Picture>();
  const now = choices ?? query.data?.mine ?? plain;
  const save = useChange({
    send: async () => {
      const path = { guildId: server.id };
      if (picture === 'removed') await removeMyCardPicture({ path, throwOnError: true });
      else if (picture) await upload(`/api/v1/servers/${server.id}/card/picture`, frames.card, picture);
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
  picture: Picture | undefined;
  onPicture: (picture: Picture | undefined) => void;
  onChange: (choices: MemberCardChoices) => void;
}) {
  const t = useText();
  const { server } = useServer();
  const about = now.about ?? '';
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
            card={{ ...asSeen(card, now), ...(picture === 'removed' && { pictureAt: null }) }}
            still
            cover={
              picture && picture !== 'removed' ? (
                <PictureCanvas frame={frames.card} picture={picture} className="block size-full" />
              ) : undefined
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
      <PicturePicker
        frame={frames.card}
        title="Set_Background"
        hint="Card_PictureHint"
        shape="aspect-3/1 w-full"
        saved={cardPicture(server.id, card)}
        picture={picture}
        onChange={onPicture}
      />
      <fieldset>
        <legend className="mb-1.5 text-small font-medium">{t('Card_Color')}</legend>
        <div className="flex flex-wrap gap-2">
          {[null, ...cardColors].map((color) => (
            <label
              key={color ?? 'auto'}
              title={t(color ? `Card_Color_${color}` : 'Card_ColorAuto')}
              className={cn(
                'relative grid size-10 cursor-pointer place-items-center rounded-control text-bg max-md:size-11',
                'has-checked:ring-2 has-checked:ring-text has-checked:ring-offset-2 has-checked:ring-offset-surface',
                'has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-brand',
                color ? colorClass[color] : colorOf(card.userId),
              )}
            >
              <input
                type="radio"
                name="card-color"
                checked={now.color === color}
                onChange={() => onChange({ ...now, color })}
                aria-label={t(color ? `Card_Color_${color}` : 'Card_ColorAuto')}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
              {!color && <Icon name="refresh" />}
            </label>
          ))}
        </div>
      </fieldset>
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
