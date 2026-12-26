import { useState } from 'react';
import type { BattlegroundsCard } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import {
  artOf,
  cardFrame,
  factsOf,
  goesWith,
  keywordHint,
  keywordName,
  keywords,
  kindName,
  otherName,
  type Run,
  renderOf,
  runsOf,
  typeName,
  wordsOf,
} from './battlegrounds';

/** The square painting of a card; an empty frame when it can't be shown. */
export function Painting({ card, large, className }: { card: BattlegroundsCard; large?: boolean; className?: string }) {
  const { server } = useServer();
  const [failed, setFailed] = useState(false);
  return (
    <span className={cn('block aspect-square shrink-0 overflow-hidden rounded-control bg-surface-2', className)}>
      {!failed && (
        <img
          src={artOf(server.id, card, large)}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          // Narrow paintings have white strips at the sides.
          className="size-full scale-142 object-cover"
        />
      )}
    </span>
  );
}

/** The card as in the game; its painting when there is no such picture. */
export function CardPicture({
  card,
  large,
  className,
}: {
  card: BattlegroundsCard;
  large?: boolean;
  className?: string;
}) {
  const t = useText();
  const { server } = useServer();
  const [failed, setFailed] = useState(false);
  const source = failed ? undefined : renderOf(server.id, card, t.language, large);
  const { left, top, width, height, of } = cardFrame;
  const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;
  if (!source) return <Painting card={card} large={large} className={cn('rounded-card', className)} />;
  return (
    <span className={cn('relative block overflow-hidden', className)} style={{ aspectRatio: `${width} / ${height}` }}>
      <img
        src={source}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="absolute max-w-none"
        style={{ width: percent(of[0], width), left: percent(-left, width), top: percent(-top, height) }}
      />
    </span>
  );
}

/** A card's text with its own bold words; those that changed are marked as well. */
export const Words = ({ runs, mark }: { runs: Run[]; mark?: 'before' | 'after' }) =>
  runs.map((run, index) => {
    const Tag = run.changed ? (mark === 'before' ? 'del' : 'ins') : 'span';
    return (
      <Tag
        // biome-ignore lint/suspicious/noArrayIndexKey: the pieces of a text have no other name.
        key={index}
        className={cn(
          run.bold && 'font-semibold',
          run.italic && 'italic',
          run.changed && 'rounded-[3px] px-0.5',
          run.changed && (mark === 'before' ? 'bg-danger-tint text-danger' : 'bg-mint-tint text-mint no-underline'),
        )}
      >
        {run.text}
      </Tag>
    );
  });

/** The numbers of a card the way players say them: tier, attack/health, armor, price. */
export function Stats({ card }: { card: BattlegroundsCard }) {
  const t = useText();
  return (
    <span className="flex shrink-0 flex-wrap items-center gap-1.5 text-small font-semibold tabular-nums">
      {card.tier !== null && (
        <span className="inline-flex items-center gap-0.5" title={t('Hs_TierN', card.tier)}>
          <Icon name="star" className="size-3.5 text-c-amber" />
          <span className="sr-only">{t('Hs_Tier')} </span>
          {card.tier}
        </span>
      )}
      {card.attack !== null && (
        <span className="rounded-control bg-surface-2 px-1.5" title={`${t('Hs_Attack')} / ${t('Hs_Health')}`}>
          {card.attack}/{card.health}
        </span>
      )}
      {card.armor !== null && (
        <span className="inline-flex items-center gap-0.5" title={t('Hs_Armor')}>
          <Icon name="shield" className="size-3.5 text-text-subtle" />
          <span className="sr-only">{t('Hs_Armor')} </span>
          {card.armor}
        </span>
      )}
      {card.cost !== null && (
        <span
          className="inline-flex items-center gap-0.5"
          title={t(card.kind === 'timewarped' ? 'Hs_Chronum' : 'Hs_Cost')}
        >
          <Icon name="coin" className="size-3.5 text-c-amber" />
          <span className="sr-only">{t('Hs_Cost')} </span>
          {card.cost}
        </span>
      )}
    </span>
  );
}

/** A card as a picture that opens it. Heroes have only their painting, so their power is written under it. */
export function CardTile({ card, onOpen, small }: { card: BattlegroundsCard; onOpen: () => void; small?: boolean }) {
  const t = useText();
  const words = wordsOf(card, t.language);
  const hero = card.kind === 'hero';
  return (
    <button
      type="button"
      aria-label={words.name}
      onClick={onOpen}
      className={cn(
        'flex w-full min-w-0 flex-col rounded-card text-left motion-safe:transition-transform motion-safe:duration-180 motion-safe:hover:-translate-y-1',
        hero && 'gap-2 border border-border bg-surface p-3 hover:border-border-hover',
      )}
    >
      <CardPicture card={card} className="w-full" />
      {hero && (
        <>
          <span lang={t.language === 'ru' ? 'ru' : 'en'} className="block font-semibold wrap-anywhere">
            {words.name}
          </span>
          {!small && (
            <>
              <Stats card={card} />
              <span lang={t.language === 'ru' ? 'ru' : 'en'} className="block text-small text-text-muted">
                <Words runs={runsOf(words.text)} />
              </span>
            </>
          )}
        </>
      )}
    </button>
  );
}

/** A card as a line: quick to read through many of them. */
export function CardRow({ card, onOpen }: { card: BattlegroundsCard; onOpen: () => void }) {
  const t = useText();
  const words = wordsOf(card, t.language);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full min-w-0 items-start gap-3 rounded-card border border-border bg-surface p-3 text-left transition-colors duration-120 hover:border-border-hover hover:bg-hover"
    >
      <Painting card={card} className="size-14" />
      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span lang={t.language === 'ru' ? 'ru' : 'en'} className="font-semibold wrap-anywhere">
            {words.name}
          </span>
          <Stats card={card} />
        </span>
        <span className="block text-caption text-text-subtle">
          {[
            kindName(card, t),
            ...card.types.map((type) => typeName(type, t)),
            ...(card.duos ? [t('Hs_Duos')] : []),
          ].join(' · ')}
        </span>
        <span lang={t.language === 'ru' ? 'ru' : 'en'} className="block text-small text-text-muted">
          <Words runs={runsOf(words.text)} />
        </span>
      </span>
    </button>
  );
}

/** All about one card, and what it goes well with. */
export function CardSheet({
  card,
  cards,
  onOpen,
  close,
}: {
  card: BattlegroundsCard;
  cards: BattlegroundsCard[];
  onOpen: (card: BattlegroundsCard) => void;
  close: () => void;
}) {
  const t = useText();
  const words = wordsOf(card, t.language);
  const lang = t.language === 'ru' ? 'ru' : 'en';
  const other = otherName(card, t.language);
  const known = [...card.keywords, ...card.mentions].filter((id) => id in keywords);
  const friends = goesWith(card, cards);
  return (
    <Sheet open wide onOpenChange={(open) => !open && close()} title={words.name} description={kindName(card, t)}>
      <div className="grid gap-6 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        <CardPicture
          key={card.id}
          card={card}
          large
          className="page-in mx-auto w-full max-w-60 self-start md:max-w-none"
        />
        <div className="min-w-0 space-y-5">
          <div className="space-y-2">
            {words.power && (
              <p>
                <span className="text-small text-text-subtle">{t('Hs_Power')}: </span>
                <span lang={lang} className="font-semibold">
                  {words.power}
                </span>
              </p>
            )}
            {words.text && (
              <p lang={lang} className="whitespace-pre-line">
                <Words runs={runsOf(words.text)} />
              </p>
            )}
            {other !== words.name && (
              <p lang={lang === 'ru' ? 'en' : 'ru'} className="text-small text-text-subtle">
                {other}
              </p>
            )}
            {card.duos && <Badge tone="info">{t('Hs_DuosOnly')}</Badge>}
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
            {factsOf(card, t).map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-small text-text-subtle">{label}</dt>
                <dd className="wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
          {known.length > 0 && (
            <dl className="space-y-2 rounded-card bg-surface-2 p-3 text-small">
              {known.map((id) => (
                <div key={id}>
                  <dt className="inline font-semibold">{keywordName(id, t)}: </dt>
                  <dd className="inline text-text-muted">{t(keywordHint(id))}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
      {friends.length > 0 && (
        <section className="mt-6">
          <h3 className="font-semibold">{t('Hs_GoesWith')}</h3>
          <p className="mb-3 text-small text-text-subtle">{t('Hs_GoesWithHint')}</p>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:gap-3">
            {friends.map((friend) => (
              <li key={friend.id} className="flex min-w-0">
                <CardTile card={friend} small onOpen={() => onOpen(friend)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </Sheet>
  );
}
