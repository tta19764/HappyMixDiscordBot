import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card, IconButton } from '@/components/ui';
import { Pick } from '@/groups/MatchRow';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Check, Empty } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import {
  anySouvenir,
  heroes,
  heroOf,
  heroPicture,
  type Run,
  type Souvenir,
  say,
  souvenirsFor,
  withSouvenir,
} from './event';
import { Chooser, Options, Search, SouvenirPicture } from './parts';

const atOnce = 24;

/** Every souvenir with its picture: what it does, for whom, and whether it helps to win. */
export function Souvenirs({ run, onChange }: { run: Run; onChange: (run: Run) => void }) {
  const t = useText();
  const [filter, setFilter] = useState({ ...anySouvenir, whose: run.hero });
  const [shown, setShown] = useState(atOnce);
  const found = souvenirsFor(filter);
  const hero = heroes.find(({ key }) => key === filter.whose);
  const groups = [
    { key: 'all', name: t('De_WhoseAll') },
    { key: 'shared', name: t('De_WhoseShared') },
  ];
  const change = (next: Partial<typeof filter>) => {
    setFilter({ ...filter, ...next });
    setShown(atOnce);
  };
  return (
    <div className="space-y-4">
      <p className="max-w-prose text-text-muted">{t('De_SouvenirFacts')}</p>
      <div className="grid items-center gap-3 md:grid-cols-[minmax(0,1fr)_16rem_auto]">
        <Search label={t('De_FindSouvenir')} value={filter.search} onChange={(search) => change({ search })} />
        <Chooser
          title={t('De_Whose')}
          find={t('De_FindName')}
          className="justify-start"
          button={
            <>
              {hero ? <Pick name={hero.name} url={heroPicture(hero.key)} /> : <Icon name="search" />}
              <span className="truncate">{hero?.name ?? groups.find(({ key }) => key === filter.whose)?.name}</span>
            </>
          }
        >
          {(search, close) => (
            <Options
              chosen={filter.whose}
              options={[
                ...groups,
                ...heroes.map(({ key, name }) => ({
                  key,
                  name,
                  picture: <Pick name={name} url={heroPicture(key)} className="h-8 w-14" />,
                })),
              ].filter(({ name }) => name.toLowerCase().includes(search.trim().toLowerCase()))}
              onChoose={(whose) => {
                change({ whose });
                close();
              }}
            />
          )}
        </Chooser>
        <Check
          label={t('De_OnlyGood')}
          checked={filter.good}
          onChange={(event) => change({ good: event.target.checked })}
        />
      </div>
      {found.length === 0 && <Empty title={t('De_NoSouvenir')} body={t('De_NoHeroBody')} />}
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {found.slice(0, shown).map((one) => (
          <li key={one.key} className="flex">
            <One
              souvenir={one}
              has={run.souvenirs.includes(one.key)}
              onToggle={() => onChange(withSouvenir(run, one.key))}
            />
          </li>
        ))}
      </ul>
      {found.length > shown && (
        <Button className="w-full" onClick={() => setShown(shown + atOnce)}>
          {t('De_ShowMore')}
        </Button>
      )}
    </div>
  );
}

function One({ souvenir, has, onToggle }: { souvenir: Souvenir; has: boolean; onToggle: () => void }) {
  const t = useText();
  const { format } = useServer();
  const { hero, more, by } = souvenir;
  const name = say(souvenir.name, t.language);
  return (
    <Card className={cn('flex w-full gap-3 p-4', has && 'border-transparent bg-mint-tint')}>
      <SouvenirPicture souvenir={souvenir} className="h-12 w-16" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <strong className="block font-semibold">{name}</strong>
        <p className="text-small">{souvenir.text[t.language]}</p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-text-muted">
          <span title={t('De_MoreHint')}>
            {more === null ? (
              <Badge>{t('De_FewRuns')}</Badge>
            ) : (
              <Badge tone={more >= 2 ? 'good' : more <= -2 ? 'warn' : 'plain'}>
                {t('De_More', `${more > 0 ? '+' : ''}${format.number(more)}`)}
              </Badge>
            )}
          </span>
          {hero
            ? t('De_OnlyFor', heroOf(hero).name)
            : by.length > 0 && t('De_Best', by.map((one) => heroOf(one.hero).name).join(', '))}
        </p>
      </div>
      <IconButton
        label={`${t('De_Have')}: ${name}`}
        aria-pressed={has}
        onClick={onToggle}
        className="rounded-full aria-pressed:border-transparent aria-pressed:bg-mint-fill aria-pressed:text-brand-ink"
      >
        <Icon name={has ? 'check' : 'plus'} />
      </IconButton>
    </Card>
  );
}
