import { type ReactNode, useState } from 'react';
import { Fold } from '@/admin/parts';
import type { Ghost, GhostEntry, GhostFact } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty, inputClass } from '@/plan/parts';
import { Evidence } from './Evidence';
import { findGhosts } from './fit';
import { evidenceLook, mechanicKinds } from './names';

/** Every ghost with how to tell it apart. */
export function Ghosts({ ghosts, evidence }: { ghosts: GhostEntry[]; evidence: string[] }) {
  const t = useText();
  const [text, setText] = useState('');
  const [wanted, setWanted] = useState<string[]>([]);
  const [open, setOpen] = useState<Ghost>();
  const found = findGhosts(ghosts, text, wanted, (id) => t(evidenceLook(id).label));
  return (
    <div className="page-in space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label={t('Ph_Search')}
          placeholder={t('Ph_Search')}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className={cn(inputClass, 'sm:max-w-96')}
        />
        <fieldset aria-label={t('Ph_FilterEvidence')} className="flex flex-wrap gap-2">
          {evidence.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={wanted.includes(id)}
              onClick={() => setWanted(wanted.includes(id) ? wanted.filter((item) => item !== id) : [...wanted, id])}
              className="icon-host min-h-9.5 rounded-control border border-border-strong px-2.5 transition-colors duration-120 hover:border-border-hover aria-pressed:border-brand aria-pressed:bg-surface-2 aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset max-md:min-h-11"
            >
              <Evidence id={id} />
            </button>
          ))}
        </fieldset>
      </div>
      {found.length === 0 ? (
        <Empty title={t('Ph_NoGhosts')} />
      ) : (
        <ul className="grid gap-3 sm:auto-rows-fr sm:grid-cols-2 xl:grid-cols-3">
          {found.map(({ ghost }) => (
            <li key={ghost.id} className="flex min-w-0">
              <GhostCard
                ghost={ghost}
                evidence={[...ghost.evidence, ...ghost.extraEvidence.map((item) => item.evidence)]}
                clues={2}
                show={() => setOpen(ghost)}
              />
            </li>
          ))}
        </ul>
      )}
      <GhostSheet ghost={open} close={() => setOpen(undefined)} />
    </div>
  );
}

/** A ghost in short: its evidence, when it hunts, how fast it is and how to know it. Pressing it opens the rest. */
export function GhostCard({
  ghost,
  evidence,
  heading,
  clues,
  show,
  aside,
}: {
  ghost: Ghost;
  evidence: string[];
  heading?: string;
  /** How many clues to show. */
  clues: number;
  show: () => void;
  aside?: ReactNode;
}) {
  const t = useText();
  return (
    <Card className="relative flex w-full min-w-0 flex-col gap-2.5 p-3.5 transition-colors duration-120 hover:border-border-hover">
      <div className="flex min-h-7 items-start gap-2">
        <h3 className="min-w-0 flex-1 font-semibold">
          <button
            type="button"
            onClick={show}
            aria-label={`${t('Ph_Details')}: ${ghost.name}`}
            className="max-w-full truncate text-left after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-focus"
          >
            {ghost.name}
          </button>
        </h3>
        {aside}
      </div>
      <div className="space-y-1.5">
        {heading && <p className="text-caption text-text-subtle">{heading}</p>}
        <ul className="flex flex-wrap gap-x-3.5 gap-y-1.5">
          {evidence.map((id) => (
            <li key={id} className="min-w-0">
              <Evidence
                id={id}
                note={
                  ghost.forcedEvidence.includes(id)
                    ? t('Ph_Always')
                    : ghost.evidence.includes(id)
                      ? undefined
                      : t('Ph_Fake')
                }
              />
            </li>
          ))}
        </ul>
      </div>
      <ul className="space-y-1 text-small text-text-muted">
        {ghost.clues.slice(0, clues).map((clue) => (
          <li key={clue}>{clue}</li>
        ))}
      </ul>
      <dl className="mt-auto grid grid-cols-2 gap-3 border-t border-border pt-2 text-small">
        <div className="flex gap-2">
          <Icon name="ghost" className="size-4.5 text-text-subtle" />
          <div className="min-w-0">
            <dt className="text-caption text-text-subtle">{t('Ph_Hunts')}</dt>
            <dd className="font-medium">{ghost.huntThreshold.value}</dd>
          </div>
        </div>
        <div className="flex gap-2">
          <Icon name="activity" className="size-4.5 text-text-subtle" />
          <div className="min-w-0">
            <dt className="text-caption text-text-subtle">{t('Ph_Speed')}</dt>
            <dd className="font-medium">{ghost.speed.base}</dd>
          </div>
        </div>
      </dl>
    </Card>
  );
}

function EvidenceList({ ghost }: { ghost: Ghost }) {
  const t = useText();
  return (
    <ul className="space-y-1.5">
      {ghost.evidence.map((id) => (
        <li key={id}>
          <Evidence id={id} note={ghost.forcedEvidence.includes(id) ? t('Ph_Always') : undefined} />
        </li>
      ))}
      {ghost.extraEvidence.map(({ evidence }) => (
        <li key={evidence}>
          <Evidence id={evidence} note={t('Ph_Fake')} />
        </li>
      ))}
    </ul>
  );
}

/** Everything known about one ghost, beside the page. */
export function GhostSheet({ ghost, close }: { ghost: Ghost | undefined; close: () => void }) {
  const t = useText();
  // The last ghost stays while the sheet slides away.
  const [last, setLast] = useState(ghost);
  if (ghost && ghost !== last) setLast(ghost);
  const shown = ghost ?? last;
  return (
    <Sheet
      open={ghost !== undefined}
      onOpenChange={(open) => !open && close()}
      title={shown?.name ?? ''}
      description={shown?.summary}
    >
      {shown && (
        <div className="space-y-6">
          <EvidenceList ghost={shown} />
          <dl className="space-y-3">
            <Line label={t('Ph_Hunts')} value={shown.huntThreshold.value} note={shown.huntThreshold.notes} />
            <Line label={t('Ph_Speed')} value={shown.speed.base} />
            <Line label={t('Ph_Strength')} value={shown.strength} />
            <Line label={t('Ph_Weakness')} value={shown.weakness} />
          </dl>
          <Texts title={t('Ph_HowToTell')} texts={[...shown.clues, ...shown.detection]} />
          <Facts title={t('Ph_SpeedChanges')} facts={shown.speed.conditional} />
          <Facts title={t('Ph_Abilities')} facts={shown.abilities} />
          <Facts title={t('Ph_HuntBehaviour')} facts={shown.hunt} />
          <Facts title={t('Ph_Events')} facts={shown.events} />
          <Facts title={t('Ph_Notes')} facts={shown.notes} />
          <Texts title={t('Ph_Unverified')} texts={shown.unverified} />
          <Fold title={t('Ph_KindsTitle')}>
            <dl className="space-y-3">
              {Object.values(mechanicKinds).map(([label, help, tone]) => (
                <div key={label}>
                  <dt>
                    <Badge tone={tone}>{t(label)}</Badge>
                  </dt>
                  <dd className="mt-1 text-small text-text-muted">{t(help)}</dd>
                </div>
              ))}
            </dl>
          </Fold>
          <div className="space-y-2">
            <p className="text-caption text-text-subtle">{t('Ph_Verified', shown.verifiedVersion)}</p>
            {shown.sources.map((url) => (
              <SourceLink key={url} url={url} />
            ))}
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** Where the facts are from, as a link of full width. */
export const SourceLink = ({ url }: { url: string }) => (
  <a
    href={url}
    target="_blank"
    rel="noreferrer"
    className="flex min-h-10 items-center rounded-control border border-border-strong px-3 text-small font-medium wrap-anywhere hover:border-border-hover hover:bg-hover"
  >
    {new URL(url).hostname.replace(/^www\./, '')}
  </a>
);

const Line = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div>
    <dt className="text-small text-text-subtle">{label}</dt>
    <dd>{value}</dd>
    {note && <dd className="text-small text-text-muted">{note}</dd>}
  </div>
);

const Texts = ({ title, texts }: { title: string; texts: string[] }) =>
  texts.length > 0 && (
    <section>
      <h3 className="mb-2 font-semibold">{title}</h3>
      <ul className="list-disc space-y-1.5 pl-5 text-small text-text-muted">
        {texts.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
    </section>
  );

function Facts({ title, facts }: { title: string; facts: GhostFact[] }) {
  const t = useText();
  return (
    facts.length > 0 && (
      <section>
        <h3 className="mb-2 font-semibold">{title}</h3>
        <ul className="space-y-2.5 text-small text-text-muted">
          {facts.map(({ text, kind }) => (
            <li key={text} className="flex flex-col items-start gap-1">
              <Badge tone={mechanicKinds[kind][2]}>{t(mechanicKinds[kind][0])}</Badge>
              {text}
            </li>
          ))}
        </ul>
      </section>
    )
  );
}
