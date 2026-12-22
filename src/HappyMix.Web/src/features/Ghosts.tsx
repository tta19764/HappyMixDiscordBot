import { useState } from 'react';
import { Fold } from '@/admin/parts';
import type { Ghost, GhostEntry, GhostFact, MechanicKind } from '@/api/generated';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, Card, type Tone } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { Empty, inputClass } from '@/plan/parts';
import { Evidence, evidenceLook } from './Evidence';

/** Every ghost with how to tell it apart. */
export function Ghosts({ ghosts }: { ghosts: GhostEntry[] }) {
  const t = useText();
  const [text, setText] = useState('');
  const [open, setOpen] = useState<Ghost>();
  const wanted = text.trim().toLocaleLowerCase();
  const found = ghosts.filter(
    ({ ghost }) =>
      ghost.name.toLocaleLowerCase().includes(wanted) ||
      ghost.evidence.some((id) => t(evidenceLook(id).label).toLocaleLowerCase().includes(wanted)),
  );
  return (
    <div className="page-in space-y-4">
      <input
        type="search"
        aria-label={t('Ph_Search')}
        placeholder={t('Ph_Search')}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className={cn(inputClass, 'sm:max-w-96')}
      />
      {found.length === 0 ? (
        <Empty title={t('Ph_NoGhosts')} />
      ) : (
        <ul className="grid auto-rows-fr gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {found.map(({ ghost }) => (
            <li key={ghost.id} className="flex min-w-0">
              <GhostCard ghost={ghost} show={() => setOpen(ghost)} />
            </li>
          ))}
        </ul>
      )}
      <GhostSheet ghost={open} close={() => setOpen(undefined)} />
    </div>
  );
}

function GhostCard({ ghost, show }: { ghost: Ghost; show: () => void }) {
  const t = useText();
  return (
    <Card className="flex w-full min-w-0 flex-col gap-3 p-4">
      <h2 className="text-heading font-semibold">{ghost.name}</h2>
      <EvidenceList ghost={ghost} />
      <ul className="list-disc space-y-1 pl-5 text-small text-text-muted marker:text-text-subtle">
        {ghost.clues.slice(0, 3).map((clue) => (
          <li key={clue}>{clue}</li>
        ))}
      </ul>
      <dl className="mt-auto grid grid-cols-2 gap-3 border-t border-border pt-3 text-small">
        <div>
          <dt className="text-caption text-text-subtle">{t('Ph_Hunts')}</dt>
          <dd className="font-medium">{ghost.huntThreshold.value}</dd>
        </div>
        <div>
          <dt className="text-caption text-text-subtle">{t('Ph_Speed')}</dt>
          <dd className="font-medium">{ghost.speed.base}</dd>
        </div>
      </dl>
      <Button className="w-full" onClick={show} aria-label={`${t('Ph_Details')}: ${ghost.name}`}>
        {t('Ph_Details')}
      </Button>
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

const kinds: Record<MechanicKind, [TextKey, TextKey, Tone]> = {
  guaranteed: ['Ph_Kind_guaranteed', 'Ph_Kind_guaranteed_Help', 'good'],
  conditional: ['Ph_Kind_conditional', 'Ph_Kind_conditional_Help', 'info'],
  random: ['Ph_Kind_random', 'Ph_Kind_random_Help', 'warn'],
  statistical: ['Ph_Kind_statistical', 'Ph_Kind_statistical_Help', 'plain'],
};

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
              {Object.values(kinds).map(([label, help, tone]) => (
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
              <Badge tone={kinds[kind][2]}>{t(kinds[kind][0])}</Badge>
              {text}
            </li>
          ))}
        </ul>
      </section>
    )
  );
}
