import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import type { HomeInvitation, HomeJoinRequest, HomeNeeds, HomeVote } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { MapBadge } from '@/components/Logos';
import { votesOnMaps } from '@/components/pictured';
import { Badge, Bar, Button, Card, LinkButton, type Tone } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { PersonButton } from '@/people/PersonCard';
import { optionLabel } from '@/plan/votes';
import { useServer } from '@/shell/ServerContext';
import { listNeeds, type Need, useAnswer } from './needs';
import { Poster } from './Poster';
import { Section } from './Section';

const heads: Record<Need['kind'], { icon: IconName; label: TextKey }> = {
  event: { icon: 'events', label: 'Needs_Event' },
  vote: { icon: 'votes', label: 'Needs_Vote' },
  join: { icon: 'groups', label: 'Needs_Join' },
};

/** Cards for what waits for me. On a phone the first is a whole card and the others are rows that open in its place. */
export function NeedsBlock({ data }: { data: HomeNeeds }) {
  const t = useText();
  const needs = listNeeds(data);
  const [chosen, setChosen] = useState<string>();
  const front = needs.find((need) => need.key === chosen) ?? needs[0];
  return (
    <Section title="Block_needs">
      <ul
        className={cn(
          'grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4',
          needs.length === 4 ? 'min-[88rem]:grid-cols-4' : 'xl:grid-cols-3',
        )}
      >
        <AnimatePresence initial={false} mode="popLayout">
          {needs.map((need, index) => (
            <motion.li
              key={need.key}
              layout="position"
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className={cn('flex', need === front ? 'max-md:-order-1' : 'max-md:flex-col')}
            >
              <Card
                className={cn(
                  'icon-host flex min-h-58 w-full flex-col p-5 max-md:min-h-0',
                  need !== front && 'max-md:hidden',
                )}
              >
                <NeedCard
                  need={need}
                  position={needs.length > 1 ? t('Needs_Of', index + 1, needs.length) : undefined}
                />
              </Card>
              {need !== front && <CompactRow need={need} onClick={() => setChosen(need.key)} />}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </Section>
  );
}

function useNeedText(need: Need): { title: string; badge: string; tone: Tone } {
  const t = useText();
  const { person, format } = useServer();
  if (need.kind === 'event') {
    const days = format.daysAway(need.item.start);
    const evening = Number(format.time(need.item.start).slice(0, 2)) >= 17;
    return {
      title: need.item.title,
      badge: days === 0 && evening ? t('Needs_Tonight') : format.day(need.item.start),
      tone: days <= 0 ? 'warn' : 'plain',
    };
  }
  if (need.kind === 'vote') return { title: need.item.question, badge: format.left(need.item.closesAt), tone: 'plain' };
  return {
    title: t('Needs_WantsToJoin', person(need.item.userId).name, need.item.groupName),
    badge: t('Needs_New'),
    tone: 'info',
  };
}

function CompactRow({ need, onClick }: { need: Need; onClick: () => void }) {
  const t = useText();
  const { title, badge } = useNeedText(need);
  return (
    <button
      type="button"
      onClick={onClick}
      className="icon-host flex min-h-14.5 w-full items-center gap-4 rounded-card border border-border bg-surface px-4 py-2.5 text-left md:hidden"
    >
      <Icon name={heads[need.kind].icon} className="text-text-subtle" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-small font-medium">{title}</span>
        <span className="block text-caption text-text-muted">
          {t(heads[need.kind].label)}
          {need.kind !== 'join' && `, ${badge}`}
        </span>
      </span>
      <Icon name="next" className="text-text-muted" />
    </button>
  );
}

function NeedCard({ need, position }: { need: Need; position: string | undefined }) {
  const t = useText();
  const { title, badge, tone } = useNeedText(need);
  return (
    <>
      <div className="mb-3 flex items-center gap-2.5 text-caption text-text-muted">
        <Icon name={heads[need.kind].icon} className="size-4.5" />
        <span className="flex-1">
          {position && <span className="md:hidden">{position} · </span>}
          {t(heads[need.kind].label)}
        </span>
        <Badge tone={tone}>{badge}</Badge>
      </div>
      <h3 className="text-heading font-semibold wrap-anywhere">
        {need.kind === 'event' ? <EventLink item={need.item}>{title}</EventLink> : title}
      </h3>
      {need.kind === 'event' && <EventBody need={need} item={need.item} />}
      {need.kind === 'vote' && <VoteBody need={need} vote={need.item} />}
      {need.kind === 'join' && <JoinBody need={need} item={need.item} />}
    </>
  );
}

const EventLink = ({ item, children }: { item: HomeInvitation; children: ReactNode }) => (
  <AppLink href={`/events/${useServer().server.id}/${item.eventId}?date=${item.date}`} className="hover:underline">
    {children}
  </AppLink>
);

/** Two buttons; the chosen one stays filled while the card goes away. */
function YesNo({ need, yes, no }: { need: Need; yes: TextKey; no: TextKey }) {
  const t = useText();
  const { mutate } = useAnswer();
  const [picked, setPicked] = useState<boolean>();
  const answer = (value: boolean) => {
    setPicked(value);
    mutate({ need, yes: value }, { onError: () => setPicked(undefined) });
  };
  const button = (value: boolean, label: TextKey) => (
    <Button
      variant={(picked ?? true) === value ? 'primary' : 'secondary'}
      aria-disabled={picked !== undefined}
      onClick={() => picked === undefined && answer(value)}
      className="max-md:flex-1"
    >
      {picked === value && <Icon name="check" className="size-4" />}
      {t(label)}
    </Button>
  );
  return (
    <div className="mt-auto flex gap-2 pt-4">
      {button(true, yes)}
      {button(false, no)}
    </div>
  );
}

function EventBody({ need, item }: { need: Need; item: HomeInvitation }) {
  const t = useText();
  const { person, format } = useServer();
  const names = item.going.map((id) => person(id).name);
  const list =
    names.length > 3
      ? t.count('Needs_AndMore', names.length - 2, names.slice(0, 2).join(', '), names.length - 2)
      : format.list(names);
  return (
    <>
      <p className="mt-1 text-small text-text-muted">
        {format.time(item.start)}–{format.time(item.end)}.{' '}
        {names.length > 0 && t(names.length === 1 ? 'Needs_GoingOne' : 'Needs_GoingMany', list)}
      </p>
      {item.repeats && <p className="mt-1 text-caption text-text-subtle">{t('Needs_Repeats')}</p>}
      <YesNo need={need} yes="Needs_Going" no="Needs_Cant" />
    </>
  );
}

function JoinBody({ need, item }: { need: Need; item: HomeJoinRequest }) {
  const t = useText();
  const { person } = useServer();
  return (
    <>
      <p className="mt-1 text-small text-text-muted">
        {t('Needs_YouOrganize')}{' '}
        <PersonButton
          id={item.userId}
          className="text-text underline decoration-border-strong underline-offset-3 hover:decoration-current"
        >
          {person(item.userId).name}
        </PersonButton>
      </p>
      <YesNo need={need} yes="Needs_Accept" no="Needs_Decline" />
    </>
  );
}

const shownOptions = 4;

function VoteBody({ need, vote }: { need: Need; vote: HomeVote }) {
  const t = useText();
  const { server } = useServer();
  const { mutate, isPending } = useAnswer();
  const [picked, setPicked] = useState<number[]>([]);
  const voted = vote.mine.length > 0;
  const total = Math.max(1, vote.voters);
  const lead = Math.max(...vote.options.map((option) => option.votes));
  const maps = votesOnMaps(vote.options);
  const href = `/app/servers/${server.id}/votes`;
  const outside = vote.inDiscord || vote.options.length > shownOptions;
  const send = (positions: number[]) => !voted && !isPending && mutate({ need, positions });
  return (
    <>
      <p className="mt-1 mb-2 text-small text-text-muted">
        {vote.groupName && `${vote.groupName}. `}
        {vote.audience ? t('Needs_VotedOf', vote.voters, vote.audience) : t.count('Needs_Voted', vote.voters)}
        {vote.multiple && !vote.inDiscord && `. ${t('Needs_Several')}`}
      </p>
      {vote.inDiscord && <p className="text-small text-text-muted">{t('Needs_InDiscord')}</p>}
      <ul className="-mx-2">
        {vote.options.slice(0, shownOptions).map((option) => {
          const mine = voted ? vote.mine.includes(option.position) : picked.includes(option.position);
          const content = (
            <>
              <span className="mb-1 flex items-center gap-2 text-small">
                {option.imageUrl && (
                  <Poster url={option.imageUrl} className="aspect-auto h-8 w-auto max-w-14 self-center" />
                )}
                {maps && <MapBadge name={option.label} className="size-7" />}
                {mine && <Icon name="check" className="size-4 text-mint" />}
                <span className="min-w-0 flex-1 truncate text-left">{optionLabel(t, vote, option)}</span>
                <span className="text-text-muted">{option.votes}</span>
              </span>
              <Bar value={option.votes / total} tone={mine || (option.votes === lead && lead > 0) ? 'good' : 'plain'} />
            </>
          );
          const row = 'block w-full rounded-control px-2 py-1.5';
          return (
            <li key={option.position}>
              {vote.inDiscord ? (
                <div className={row}>{content}</div>
              ) : (
                <button
                  type="button"
                  aria-pressed={mine}
                  disabled={voted}
                  onClick={() =>
                    vote.multiple
                      ? setPicked(
                          mine ? picked.filter((item) => item !== option.position) : [...picked, option.position],
                        )
                      : send([option.position])
                  }
                  className={cn(
                    row,
                    'transition-colors duration-120 hover:bg-hover disabled:cursor-default disabled:hover:bg-transparent max-md:py-2.5',
                  )}
                >
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {(vote.multiple || outside) && (
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          {vote.multiple && !vote.inDiscord && (
            <Button variant="primary" disabled={picked.length === 0 || voted} onClick={() => send(picked)}>
              {t('Needs_Send')}
            </Button>
          )}
          {outside && <LinkButton href={href}>{t('Needs_OpenVote')}</LinkButton>}
        </div>
      )}
    </>
  );
}
