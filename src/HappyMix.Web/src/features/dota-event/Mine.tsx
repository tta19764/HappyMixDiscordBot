import { type ReactNode, useState } from 'react';
import { Fold } from '@/admin/parts';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card } from '@/components/ui';
import { Pick } from '@/groups/MatchRow';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { augmentsHad, augmentsNext, effectOf, souvenirsNext, souvenirsToAdd } from './advice';
import {
  type Augment,
  abilities,
  augmentKey,
  grows,
  heroOf,
  heroPicture,
  item,
  kinds,
  type Level,
  levels,
  say,
  souvenirOf,
  souvenirs,
  withAugment,
  withLearned,
  withSouvenir,
} from './event';
import { Items } from './Items';
import { Bonuses } from './Points';
import {
  AbilityPicture,
  Chooser,
  Drop,
  Have,
  HeroChooser,
  type HeroProps,
  Options,
  Raised,
  SouvenirPicture,
} from './parts';
import { partnersOf } from './picks';

const shown = 3;
const shownAugments = 5;

/** Everything about the hero one plays: what to look for next, without what is already there. */
export function Mine({ run, onChange }: Omit<HeroProps, 'hero'>) {
  const t = useText();
  const { format } = useServer();
  const hero = heroOf(run.hero);
  const build = hero[run.level];
  const props = { hero, run, onChange };
  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4 sm:p-5">
        <Pick name={hero.name} url={heroPicture(hero.key)} className="h-14 w-24.5 sm:h-16 sm:w-28" />
        <div className="min-w-0 flex-1 basis-40 space-y-1.5">
          <h3 className="text-heading font-semibold">{hero.name}</h3>
          <div className="flex flex-wrap gap-2">
            <Badge>{t(kinds[hero.kind])}</Badge>
            <Badge tone={hero.cogs ? 'plain' : 'good'}>
              {hero.cogs ? t.count('De_Price', hero.cogs) : t('De_IsFree')}
            </Badge>
            {hero.story && <Badge tone="warn">{t('De_Story')}</Badge>}
          </div>
        </div>
        <HeroChooser run={run} onChoose={(key) => onChange({ ...run, hero: key })} />
        <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-3">
          <Segments
            label={t('De_Level')}
            value={run.level}
            options={(['low', 'high'] satisfies Level[]).map((level) => ({
              value: level,
              label: say(levels[level], t.language),
            }))}
            onChange={(level) => onChange({ ...run, level })}
          />
          <p className="text-small text-text-muted">
            {t('De_Won', format.number(build.winRate))} · {t('De_From', format.number(build.games))}
          </p>
        </div>
      </Card>
      <div key={hero.key} className="page-in grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <Items {...props} />
        <div className="min-w-0 space-y-5">
          <Taken {...props} />
          <Skills {...props} />
          <Augments {...props} />
        </div>
      </div>
      <Bonuses {...props} />
      <Partners {...props} />
    </div>
  );
}

const Part = ({ title, lead, children }: { title: string; lead: string; children: ReactNode }) => (
  <Card className="space-y-3 p-4 sm:p-5">
    <div>
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 text-small text-text-muted">{lead}</p>
    </div>
    {children}
  </Card>
);

function Taken({ hero, run, onChange }: HeroProps) {
  const t = useText();
  const { format } = useServer();
  const next = souvenirsNext(hero, run).slice(0, shown);
  const own = souvenirs.filter(({ key }) => run.souvenirs.includes(key));
  return (
    <Part title={t('De_Souvenirs')} lead={t('De_SouvenirsLead')}>
      <ul aria-label={t('De_Souvenirs')} className="space-y-3">
        {next.map(({ key, winRate }) => {
          const found = souvenirs.find((one) => one.key === key);
          if (!found) return null;
          const name = say(found.name, t.language);
          return (
            <li key={key} className="flex gap-3">
              <SouvenirPicture souvenir={found} />
              <div className="min-w-0 flex-1">
                <strong className="block font-medium">{name}</strong>
                <span className="block text-small text-mint tabular-nums">{t('De_Won', format.number(winRate))}</span>
                <p className="text-small text-text-muted">{found.text[t.language]}</p>
              </div>
              <Have name={name} onClick={() => onChange(withSouvenir(run, key))} />
            </li>
          );
        })}
      </ul>
      {own.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3">
          <h4 className="text-small font-medium">{t('De_YouHave')}</h4>
          <ul aria-label={`${t('De_YouHave')}: ${t('De_SouvenirsPart')}`} className="space-y-2">
            {own.map((one) => (
              <li key={one.key} className="flex items-center gap-3 rounded-control bg-mint-tint p-2">
                <SouvenirPicture souvenir={one} />
                <span className="min-w-0 flex-1">
                  <span className="block text-small font-medium">{say(one.name, t.language)}</span>
                  <span className="block text-caption text-text-muted">{one.text[t.language]}</span>
                  <span className="mt-0.5 block text-caption">{effectOf(hero, run, one.key, t, t.language)}</span>
                </span>
                <Drop name={say(one.name, t.language)} onClick={() => onChange(withSouvenir(run, one.key))} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <Chooser title={t('De_AddSouvenir')} find={t('De_FindSouvenir')}>
        {(search, close) => (
          <Options
            options={souvenirsToAdd(run, search).map((one) => ({
              key: one.key,
              name: say(one.name, t.language),
              text: one.text[t.language],
              picture: <SouvenirPicture souvenir={one} />,
            }))}
            onChoose={(key) => {
              onChange(withSouvenir(run, key));
              close();
            }}
          />
        )}
      </Chooser>
    </Part>
  );
}

function Skills({ hero, run, onChange }: HeroProps) {
  const t = useText();
  const nameOf = (key: string) => say(abilities[key]?.name ?? key, t.language);
  const learned = run.learned[hero.key] ?? 0;
  const next = hero.skills[learned];
  return (
    <Part title={t('De_Skills')} lead={t('De_SkillsLead')}>
      <p aria-live="polite" className="font-medium">
        {next ? t('De_SkillNext', nameOf(next)) : t('De_HaveAll')}
      </p>
      <ol className="grid grid-cols-5 gap-2">
        {hero.skills.map((key, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a skill comes several times, and the order never changes.
          <li key={index}>
            <button
              type="button"
              aria-pressed={index < learned}
              aria-label={`${index + 1}. ${nameOf(key)}`}
              onClick={() => onChange(withLearned(run, index + 1))}
              className={cn(
                'grid w-full justify-items-center gap-1 rounded-control border border-transparent py-1.5 text-caption text-text-muted tabular-nums transition-[opacity,border-color] duration-120 hover:border-border-hover',
                index < learned && 'opacity-45',
                index === learned && 'border-brand bg-surface-2 font-semibold text-text',
              )}
            >
              <AbilityPicture ability={key} />
              {index < learned ? <Icon name="check" className="size-4" /> : index + 1}
            </button>
          </li>
        ))}
      </ol>
    </Part>
  );
}

function Augments({ hero, run, onChange }: HeroProps) {
  const t = useText();
  const [all, setAll] = useState(false);
  const next = augmentsNext(hero, run);
  const own = augmentsHad(hero, run);
  const nameOf = ({ skill, souvenir, what }: Augment) =>
    `${say((souvenir ? souvenirOf(skill) : abilities[skill])?.name ?? skill, t.language)}: ${t(grows[what])}`;
  return (
    <Part title={t('De_Augments')} lead={t('De_AugmentsLead')}>
      {next.length === 0 && <p className="font-medium">{t('De_HaveAll')}</p>}
      <ul aria-label={t('De_Augments')} className="space-y-3">
        {next.slice(0, all ? next.length : shownAugments).map((one) => (
          <li key={augmentKey(one)} className="flex items-center gap-3">
            {one.souvenir ? (
              <SouvenirPicture souvenir={souvenirOf(one.skill)} className="h-7 w-10" />
            ) : (
              <AbilityPicture ability={one.skill} />
            )}
            <span className="min-w-0 flex-1">
              <strong className="block font-medium">{nameOf(one)}</strong>
              <Raised thing={one} />
              <span className="block text-small text-text-muted tabular-nums">
                {[
                  !one.by?.length && (one.souvenir ? t('De_Owners', one.share) : `${one.share}%`),
                  one.holder && t('De_Holder', say(item(one.holder).name, t.language)),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <Have name={nameOf(one)} onClick={() => onChange(withAugment(run, augmentKey(one)))} />
          </li>
        ))}
      </ul>
      {!all && next.length > shownAugments && (
        <Button className="w-full" onClick={() => setAll(true)}>
          {t('De_ShowAll', next.length)}
        </Button>
      )}
      {own.length > 0 && (
        <div className="space-y-1 border-t border-border pt-3">
          <h4 className="text-small font-medium">{t('De_YouHave')}</h4>
          <ul>
            {own.map((one) => (
              <li key={augmentKey(one)} className="flex items-center gap-3 text-small">
                <span className="min-w-0 flex-1">{nameOf(one)}</span>
                <Drop name={nameOf(one)} onClick={() => onChange(withAugment(run, augmentKey(one)))} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Part>
  );
}

function Partners({ hero, run, onChange }: HeroProps) {
  const t = useText();
  const { format } = useServer();
  return (
    <Fold title={t('De_Partners')}>
      <ul className="grid gap-x-5 gap-y-1 sm:grid-cols-2">
        {partnersOf(hero.key, run.level).map(({ hero: key, winRate }) => (
          <li key={key} className="flex min-h-11 items-center gap-3">
            <Pick name={heroOf(key).name} url={heroPicture(key)} />
            <span className="min-w-0 flex-1 truncate font-medium">{heroOf(key).name}</span>
            <span className="text-small text-text-muted tabular-nums">{t('De_Won', format.number(winRate))}</span>
          </li>
        ))}
      </ul>
      <Button className="mt-3" onClick={() => onChange({ ...run, part: 'team' })}>
        {t('De_ToTeam')}
      </Button>
    </Fold>
  );
}
