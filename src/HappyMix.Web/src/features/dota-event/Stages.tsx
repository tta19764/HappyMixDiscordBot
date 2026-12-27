import { useState } from 'react';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Badge, Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import {
  type Arena,
  arenaWords,
  findArenas,
  goldBy,
  type Run,
  say,
  stageKinds,
  stageMark,
  stages,
  withDone,
} from './event';
import { Search } from './parts';

const icons: Record<string, IconName> = { boss: 'shield', show: 'star', final: 'trophy' };
const acts = [0, 1, 2];

/** The stages of a run: which one is on, what comes there and what is behind. */
export function Stages({ run, onChange }: { run: Run; onChange: (run: Run) => void }) {
  const t = useText();
  const [search, setSearch] = useState('');
  const found = findArenas(search);
  return (
    <div className="space-y-4">
      <Search label={t('De_FindArena')} value={search} onChange={setSearch} />
      {search.trim() ? (
        found.length > 0 ? (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {found.map(({ stage, arena }) => (
              <li key={arena.key}>
                <button
                  type="button"
                  onClick={() => {
                    onChange({ ...run, stage, arenas: { ...run.arenas, [stage]: arena.key } });
                    setSearch('');
                  }}
                  className="flex min-h-14 w-full items-center gap-3 rounded-card border border-border bg-surface px-4 py-2 text-left transition-colors duration-120 hover:border-border-hover hover:bg-hover"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{say(arena.name, t.language)}</span>
                    <span className="block text-small text-text-muted">
                      {say(stages[stage]?.name ?? '', t.language)}
                    </span>
                  </span>
                  <Icon name="next" className="shrink-0 text-text-subtle" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title={t('De_NoArena')} body={t('De_NoArenaBody')} />
        )
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <Road run={run} onChange={onChange} />
          <Details key={run.stage} run={run} onChange={onChange} />
        </div>
      )}
    </div>
  );
}

function Road({ run, onChange }: { run: Run; onChange: (run: Run) => void }) {
  const t = useText();
  return (
    <Card className="space-y-4 p-4">
      {acts.map((act) => (
        <section key={act} aria-label={t('De_Act', act + 1)}>
          <h3 className="mb-1.5 text-small font-medium text-text-muted">{t('De_Act', act + 1)}</h3>
          <ol className="grid grid-cols-5 gap-2">
            {stages.slice(act * 5, act * 5 + 5).map((stage, place) => {
              const index = act * 5 + place;
              const done = run.done.includes(index);
              const mark = stageMark(stage);
              const name = say(stage.name, t.language);
              return (
                <li key={index}>
                  <button
                    type="button"
                    aria-label={done ? `${name}, ${t('De_MarkDone')}` : name}
                    title={name}
                    aria-pressed={run.stage === index}
                    onClick={() => onChange({ ...run, stage: index })}
                    className={cn(
                      'icon-host relative flex h-12 w-full items-center justify-center rounded-control border border-border-strong font-semibold tabular-nums transition-colors duration-120 hover:border-border-hover hover:bg-hover',
                      done && 'border-transparent bg-mint-tint text-mint',
                      'aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand',
                    )}
                  >
                    {mark ?? <Icon name={icons[stage.kind] ?? 'star'} />}
                    {done && (
                      <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-mint-fill text-brand-ink">
                        <Icon name="check" className="size-3.5" />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </Card>
  );
}

function Details({ run, onChange }: { run: Run; onChange: (run: Run) => void }) {
  const t = useText();
  const { format } = useServer();
  const stage = stages[run.stage];
  if (!stage) return null;
  const arena = stage.arenas.find(({ key }) => key === run.arenas[run.stage]) ?? stage.arenas[0];
  const done = run.done.includes(run.stage);
  const known = arena && arenaWords[arena.key];
  return (
    <Card className="page-in space-y-5 p-4 sm:p-5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h3 className="text-heading font-semibold">{say(stage.name, t.language)}</h3>
          <Badge tone={stage.kind === 'fight' ? 'plain' : stage.kind === 'show' ? 'info' : 'warn'}>
            {t(stageKinds[stage.kind])}
          </Badge>
        </div>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-small text-text-muted">
          {stage.gold > 0 && <Fact icon="coin">{t('De_Gold', format.number(stage.gold))}</Fact>}
          {stage.kind === 'show' && <Fact icon="coin">{t('De_ShowGold')}</Fact>}
          {arena?.seconds && <Fact icon="availability">{t('De_Seconds', arena.seconds)}</Fact>}
          {stage.reroll > 0 && <Fact icon="refresh">{t('De_Reroll', format.number(stage.reroll))}</Fact>}
        </ul>
      </div>
      {stage.arenas.length > 1 && (
        <div>
          <p className="mb-1.5 text-small font-medium">{t('De_WhichArena')}</p>
          <div className="flex flex-wrap gap-2">
            {stage.arenas.map(({ key, name }) => (
              <button
                key={key}
                type="button"
                aria-pressed={key === arena?.key}
                onClick={() => onChange({ ...run, arenas: { ...run.arenas, [run.stage]: key } })}
                className="min-h-10 rounded-control border border-border-strong px-3 text-small font-medium text-text-muted transition-colors duration-120 hover:border-border-hover hover:text-text aria-pressed:border-brand aria-pressed:bg-mint-tint aria-pressed:text-text max-md:min-h-11"
              >
                {say(name, t.language)}
              </button>
            ))}
          </div>
        </div>
      )}
      {arena && known && (
        <div key={arena.key} className="page-in space-y-4">
          <Foes arena={arena} />
          <div className="grid gap-4 md:grid-cols-2">
            <Told title={t('De_Comes')}>{known.comes[t.language]}</Told>
            <Told title={t('De_Todo')} good>
              {known.todo[t.language]}
            </Told>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-border pt-4">
        <Button
          variant={done ? undefined : 'primary'}
          className="max-sm:w-full"
          onClick={() => onChange(withDone(run, run.stage))}
        >
          <Icon name={done ? 'close' : 'check'} />
          {t(done ? 'De_Undo' : 'De_MarkDone')}
        </Button>
        <p className="flex-1 basis-60 text-small text-text-muted">
          {t('De_GoldSoFar', format.number(goldBy(run.stage)))}
        </p>
      </div>
    </Card>
  );
}

const Fact = ({ icon, children }: { icon: IconName; children: string }) => (
  <li className="flex items-center gap-1.5">
    <Icon name={icon} className="size-4 opacity-70" />
    {children}
  </li>
);

const Told = ({ title, good, children }: { title: string; good?: boolean; children?: string }) => (
  <div className={cn('rounded-control p-3.5', good ? 'bg-mint-tint' : 'bg-surface-2')}>
    <h4 className={cn('mb-1 text-small font-semibold', good && 'text-mint')}>{title}</h4>
    <p>{children}</p>
  </div>
);

/** Who comes, with the numbers of the easiest level. */
function Foes({ arena: { boss, enemies } }: { arena: Arena }) {
  const t = useText();
  const { format } = useServer();
  if (!boss && !enemies?.length) return null;
  return (
    <div>
      <ul className="flex flex-wrap gap-2">
        {boss && (
          <li className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-control border border-border px-3 py-2">
            <strong className="font-semibold">{say(boss.name, t.language)}</strong>
            <span className="text-small text-text-muted tabular-nums">
              {t('De_Health', format.number(boss.health))}
              {' · '}
              {t('De_Armor', boss.armor)}
              {' · '}
              {t('De_Magic', boss.magic)}
            </span>
          </li>
        )}
        {enemies?.map(({ name, health }) => (
          <li key={say(name, 'en')} className="rounded-control border border-border px-3 py-2">
            <span className="font-medium">{say(name, t.language)}</span>
            <span className="block text-caption text-text-muted tabular-nums">
              {t('De_Health', format.number(health))}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-caption text-text-subtle">{t('De_FirstLevel')}</p>
    </div>
  );
}
