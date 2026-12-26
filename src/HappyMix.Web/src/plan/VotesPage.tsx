import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { buyExtraVotes, endVote, type PlanVote, type PlanVoteCoins } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { MapBadge } from '@/components/Logos';
import { votesOnMaps } from '@/components/pictured';
import { Sheet } from '@/components/Sheet';
import { Badge, Bar, Button, Card, LinkButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { Avatars, Empty, Loaded, PlanFrame, Segments, useChange } from './parts';
import { StartVote } from './StartVote';
import { nextChoice, optionLabel, useVote, winners } from './votes';

export function VotesPage({ start }: { start: boolean }) {
  const t = useText();
  const { queries } = useServer();
  const [view, setView] = useState<'open' | 'ended'>('open');
  const [starting, setStarting] = useState(start);
  // The search opens the form on a page that is already here.
  useEffect(() => {
    if (start) setStarting(true);
  }, [start]);
  const query = useQuery(queries.votes);
  return (
    <PlanFrame
      action={
        <Button variant="primary" onClick={() => setStarting(true)}>
          <Icon name="plus" />
          {t('Vote_Start')}
        </Button>
      }
    >
      <Segments
        label={t('Polls_Title')}
        value={view}
        onChange={setView}
        className="mb-5"
        options={[
          {
            value: 'open',
            label: (
              <>
                {t('Vote_Active')} {query.data && query.data.open.length > 0 && <span>{query.data.open.length}</span>}
              </>
            ),
          },
          { value: 'ended', label: t('Vote_Results') },
        ]}
      />
      <Loaded query={query} skeleton="h-80">
        {({ open, ended, coins }) =>
          view === 'open' ? (
            open.length === 0 ? (
              <Empty title={t('Vote_EmptyTitle')} body={t('Vote_EmptyBody')}>
                <Button variant="primary" onClick={() => setStarting(true)}>
                  {t('Vote_Start')}
                </Button>
              </Empty>
            ) : (
              <ul className="grid items-start gap-4 md:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))]">
                {open.map((vote) => (
                  <li key={vote.pollId} className="page-in">
                    <OpenVote vote={vote} coins={coins} />
                  </li>
                ))}
              </ul>
            )
          ) : ended.length === 0 ? (
            <Empty title={t('Vote_NoResults')} />
          ) : (
            <ul className="space-y-2">
              {ended.map((vote) => (
                <li key={vote.pollId}>
                  <EndedVote vote={vote} />
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      <StartVote open={starting} close={() => setStarting(false)} onStarted={() => setView('open')} />
    </PlanFrame>
  );
}

export function OpenVote({ vote, coins }: { vote: PlanVote; coins: PlanVoteCoins | null }) {
  const t = useText();
  const { person, session, format } = useServer();
  const choose = useVote();
  const [names, setNames] = useState(false);
  const total = Math.max(
    1,
    vote.options.reduce((sum, option) => sum + option.votes, 0),
  );
  const lead = Math.max(...vote.options.map((option) => option.votes));
  const canClick = vote.canVote && !vote.inDiscord;
  const pictures = vote.options.some((option) => option.imageUrl);
  const maps = votesOnMaps(vote.options);
  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <h2 className="min-w-0 flex-1 text-heading font-semibold wrap-anywhere">{vote.question}</h2>
        <Badge tone={new Date(vote.closesAt).getTime() - Date.now() < 3_600_000 ? 'warn' : 'plain'}>
          {format.left(vote.closesAt)}
        </Badge>
      </div>
      <p className="mt-1 text-small text-text-subtle">
        {t(
          'Vote_WhoBy',
          vote.groupName ?? t('Vote_Everyone'),
          vote.creatorId === session.userId ? t('Vote_ByYou') : person(vote.creatorId).name,
        )}
        {canClick && ` ${t(vote.multiple ? 'Vote_Several' : 'Vote_One')}`}
      </p>
      <ul className="-mx-2.5 mt-2.5 space-y-0.5">
        {vote.options.map((option) => {
          const mine = vote.mine.includes(option.position);
          const content = (
            <>
              {pictures && (
                <span className="h-12 w-9 shrink-0 overflow-hidden rounded-[3px] bg-surface-2">
                  {option.imageUrl && (
                    <img src={option.imageUrl} alt="" loading="lazy" className="size-full object-cover" />
                  )}
                </span>
              )}
              {maps && <MapBadge name={option.label} className="size-9" />}
              <span className="min-w-0 flex-1">
                <span className="mb-1.5 flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-left wrap-anywhere">{optionLabel(t, vote, option)}</span>
                  {mine && <Icon name="check" className="size-4 text-mint" />}
                  <b className="font-semibold">{option.votes}</b>
                </span>
                <Bar
                  value={option.votes / total}
                  tone={mine || (lead > 0 && option.votes === lead) ? 'good' : 'plain'}
                />
              </span>
            </>
          );
          const row = 'flex w-full items-center gap-3 rounded-control border border-transparent px-2.5 py-2';
          return (
            <li key={option.position}>
              {canClick ? (
                <button
                  type="button"
                  aria-pressed={mine}
                  onClick={() => choose({ vote, positions: nextChoice(vote, option.position) })}
                  className={cn(row, 'transition-colors duration-120 hover:bg-hover aria-pressed:border-mint')}
                >
                  {content}
                </button>
              ) : (
                <div className={row}>{content}</div>
              )}
              {names && (option.voters.length > 0 || option.url) && (
                <p className="px-2.5 pb-2 text-caption text-text-muted">
                  {format.list(option.voters.map((id) => person(id).name))}
                  {option.url && (
                    <a
                      href={option.url}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-2 underline underline-offset-3 hover:text-text"
                    >
                      {t('Vote_About')}
                    </a>
                  )}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {vote.coinVotes && coins && vote.canVote && !vote.inDiscord && <Extra vote={vote} coins={coins} />}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {vote.discordUrl && (
          <LinkButton
            variant={vote.inDiscord ? 'primary' : 'quiet'}
            href={vote.discordUrl}
            target="_blank"
            rel="noreferrer"
            className={cn(!vote.inDiscord && '-ml-2 px-2')}
          >
            {t(vote.inDiscord ? 'Vote_InDiscord' : 'Vote_OpenDiscord')}
            <Icon name="external" className="size-4" />
          </LinkButton>
        )}
        <Button
          variant="quiet"
          aria-expanded={names}
          onClick={() => setNames(!names)}
          className={cn('px-2', !vote.discordUrl && '-ml-2')}
        >
          {vote.audience ? t('Needs_VotedOf', vote.voters, vote.audience) : t.count('Needs_Voted', vote.voters)}
          <Icon
            name="chevron"
            className={cn('size-4 motion-safe:transition-transform motion-safe:duration-180', names && 'rotate-180')}
          />
        </Button>
        {vote.canEnd && <EndNow vote={vote} />}
      </div>
    </Card>
  );
}

function EndNow({ vote }: { vote: PlanVote }) {
  const t = useText();
  const { server } = useServer();
  const [open, setOpen] = useState(false);
  const end = useChange({
    send: () => endVote({ path: { guildId: server.id, pollId: vote.pollId }, throwOnError: true }),
    done: 'Vote_DoneEnd',
    after: () => setOpen(false),
  });
  return (
    <>
      <Button variant="quiet" onClick={() => setOpen(true)} className="ml-auto px-2">
        {t('Vote_End')}
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={t('Vote_EndTitle')}
        footer={
          <div className="flex gap-2">
            <Button variant="primary" className="flex-1" busy={end.isPending} onClick={() => end.mutate()}>
              {t('Vote_End')}
            </Button>
            <Button onClick={() => setOpen(false)}>{t('Vote_KeepOpen')}</Button>
          </div>
        }
      >
        <p>
          <b className="font-semibold">{vote.question}</b>
        </p>
        <p className="mt-2 text-text-muted">{t('Vote_EndBody')}</p>
      </Sheet>
    </>
  );
}

/** Extra votes for coins. They can't be sold back, so the price is on the button. */
function Extra({ vote, coins }: { vote: PlanVote; coins: PlanVoteCoins }) {
  const t = useText();
  const { server } = useServer();
  const next = vote.extra + 1;
  const cost = coins.price * (next ** 2 - vote.extra ** 2);
  const full = vote.extra >= coins.maxExtra;
  const buy = useChange({
    send: () =>
      buyExtraVotes({
        path: { guildId: server.id, pollId: vote.pollId },
        body: { extra: next },
        throwOnError: true,
      }),
    done: 'Vote_DoneExtra',
  });
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border pt-3">
      <p className="min-w-40 flex-1 text-small text-text-subtle">
        {vote.extra > 0 ? t.count('Vote_ExtraHave', vote.extra) : t('Vote_ExtraHint')}{' '}
        {t.count('Vote_Balance', coins.balance)}
      </p>
      {full ? (
        <Badge>{t('Vote_ExtraMost')}</Badge>
      ) : (
        <Button
          busy={buy.isPending}
          disabled={vote.mine.length === 0 || cost > coins.balance}
          onClick={() => buy.mutate()}
        >
          <Icon name="coin" />
          {t.count('Vote_ExtraBuy', cost)}
        </Button>
      )}
    </div>
  );
}

export function EndedVote({ vote }: { vote: PlanVote }) {
  const t = useText();
  const { person, format } = useServer();
  const won = winners(vote);
  const total = Math.max(
    1,
    vote.options.reduce((sum, option) => sum + option.votes, 0),
  );
  return (
    <details className="group rounded-card border border-border bg-surface">
      <summary className="icon-host flex cursor-pointer list-none items-center gap-4 px-4 py-3">
        <Icon name="trophy" className={won.length > 0 ? 'text-warn' : 'text-text-subtle'} />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold wrap-anywhere">{vote.question}</span>
          <span className="block text-small text-text-subtle">
            {won.length === 0
              ? t('Vote_NobodyVoted')
              : t(
                  won.length > 1 ? 'Vote_Tie' : 'Vote_Won',
                  format.list(won.map((option) => optionLabel(t, vote, option))),
                  won[0]?.votes ?? 0,
                )}
          </span>
        </span>
        <span className="text-small text-text-subtle max-md:hidden">
          {[vote.groupName, vote.endedAt && format.ago(vote.endedAt)].filter(Boolean).join(' · ')}
        </span>
        <Icon
          name="chevron"
          className="size-4 opacity-60 group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-180"
        />
      </summary>
      <ul className="space-y-3 border-t border-border px-4 py-4">
        {vote.options.map((option) => (
          <li key={option.position}>
            <span className="mb-1.5 flex items-center gap-2 text-small">
              <span className="min-w-0 flex-1 wrap-anywhere">{optionLabel(t, vote, option)}</span>
              <Avatars ids={option.voters} />
              <b className="font-semibold">{option.votes}</b>
            </span>
            <Bar value={option.votes / total} tone={won.includes(option) ? 'good' : 'plain'} />
          </li>
        ))}
        <li className="text-caption text-text-subtle">
          {t('Vote_StartedBy', person(vote.creatorId).name)}
          {vote.discordUrl && (
            <a
              href={vote.discordUrl}
              target="_blank"
              rel="noreferrer"
              className="ml-2 underline underline-offset-3 hover:text-text"
            >
              {t('Vote_OpenDiscord')}
            </a>
          )}
        </li>
      </ul>
    </details>
  );
}
