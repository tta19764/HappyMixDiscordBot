import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import type { EsportsTeam, ServerSetting } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Button, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useDebounced } from '@/lib/useDebounced';
import { useText } from '@/lib/useText';
import { inputClass, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { items, twitchHandle } from './values';

interface ListProps {
  setting: ServerSetting;
  value: string;
  label: string;
  onChange: (value: string) => void;
}

/** A list that follows the bot's usual one, is the server's own, or is empty on purpose. */
function OwnList({
  setting,
  value,
  label,
  onChange,
  none,
  show,
  add,
}: ListProps & {
  none: string;
  show: (item: string) => ReactNode;
  add: (list: string[], append: (item: string) => void) => ReactNode;
}) {
  const t = useText();
  // "Our own" stays chosen while its list is still empty.
  const [own, setOwn] = useState(false);
  const mode = value === 'default' ? 'default' : value || own ? 'own' : 'none';
  const list = items(value === 'default' ? setting.inherited : value);
  const full = list.length >= (setting.max ?? Number.MAX_SAFE_INTEGER);
  return (
    <div className="space-y-3">
      <Segments
        label={label}
        value={mode}
        options={[
          { value: 'default', label: t('Cfg_ListUsual') },
          { value: 'own', label: t('Cfg_ListOwn') },
          { value: 'none', label: t('Cfg_ListNone') },
        ]}
        onChange={(next) => {
          setOwn(next === 'own');
          onChange(next === 'default' ? 'default' : next === 'none' ? '' : list.join(','));
        }}
      />
      {mode === 'none' ? (
        <p className="text-small text-text-muted">{none}</p>
      ) : (
        <ul className={cn('flex flex-wrap gap-1.5', mode === 'default' && 'opacity-75')}>
          {list.map((item) => (
            <li
              key={item}
              className="page-in flex min-h-9 items-center gap-2 rounded-control border border-border bg-surface-2 pl-2.5 text-small font-medium"
            >
              {show(item)}
              {mode === 'own' ? (
                <IconButton
                  label={t('Cfg_RemoveRole', item)}
                  className="size-8 max-md:size-11"
                  onClick={() => {
                    setOwn(true);
                    onChange(list.filter((other) => other !== item).join(','));
                  }}
                >
                  <Icon name="close" className="size-3.5" />
                </IconButton>
              ) : (
                <span className="w-1" />
              )}
            </li>
          ))}
          {list.length === 0 && <li className="text-small text-text-muted">{t('Cfg_ListEmpty')}</li>}
        </ul>
      )}
      {mode === 'own' &&
        (full ? (
          <p className="text-small text-text-subtle">{t('Cfg_ListFull', list.length)}</p>
        ) : (
          add(list, (item) => onChange([...list, item].join(',')))
        ))}
    </div>
  );
}

export function TeamList({ known, ...props }: ListProps & { known: EsportsTeam[] }) {
  const t = useText();
  const { queries } = useServer();
  const [text, setText] = useState('');
  // Teams found here have names before the page knows them.
  const [found, setFound] = useState<EsportsTeam[]>([]);
  const search = useDebounced(text.trim(), 300);
  const teams = useQuery({ ...queries.teams(props.setting.section, search), placeholderData: keepPreviousData });
  const nameOf = (id: string) => [...known, ...found].find((team) => String(team.id) === id);
  return (
    <OwnList
      {...props}
      none={t('Cfg_NoTeams')}
      show={(id) => {
        const team = nameOf(id);
        return (
          <>
            <TeamPicture id={id} team={team} />
            {team?.name ?? t('Cfg_TeamUnknown', id)}
          </>
        );
      }}
      add={(list, append) => (
        <div className="max-w-md">
          <input
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-label={t('Cfg_FindTeam')}
            placeholder={t('Cfg_FindTeam')}
            className={inputClass}
          />
          {search.length > 1 && (
            <div aria-live="polite" className="mt-1.5">
              {teams.isError ? (
                <p className="text-small text-danger">{teams.error.message}</p>
              ) : teams.data?.length === 0 ? (
                <p className="text-small text-text-muted">{t('Cfg_NoTeamFound')}</p>
              ) : (
                <ul className="max-h-72 overflow-y-auto rounded-card border border-border">
                  {teams.data?.map((team) => (
                    <li key={team.id} className="border-border not-first:border-t">
                      <button
                        type="button"
                        disabled={list.includes(String(team.id))}
                        onClick={() => {
                          setFound([...found, team]);
                          append(String(team.id));
                          setText('');
                        }}
                        className="flex min-h-11 w-full items-center gap-3 px-3 text-left hover:bg-hover disabled:opacity-45"
                      >
                        <TeamPicture id={String(team.id)} team={team} />
                        <span className="min-w-0 flex-1 truncate font-medium">{team.name}</span>
                        <span className="text-small text-text-subtle">
                          {[team.acronym, team.location].filter(Boolean).join(' · ')}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    />
  );
}

const TeamPicture = ({ id, team }: { id: string; team?: EsportsTeam }) => (
  <Avatar
    id={id}
    name={team?.acronym || team?.name || '?'}
    url={team?.imageUrl}
    className="size-5 rounded-none bg-transparent object-contain"
  />
);

export function TwitchList(props: ListProps) {
  const t = useText();
  const [text, setText] = useState('');
  const handle = twitchHandle(text);
  return (
    <OwnList
      {...props}
      none={t('Cfg_NoTwitch')}
      show={(name) => (
        <a href={`https://www.twitch.tv/${name}`} target="_blank" rel="noreferrer" className="hover:underline">
          {name}
        </a>
      )}
      add={(list, append) => {
        const submit = () => {
          if (!handle || list.includes(handle)) return;
          append(handle);
          setText('');
        };
        return (
          <div className="flex max-w-md flex-wrap gap-2">
            <input
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && submit()}
              aria-label={t('Cfg_TwitchAdd')}
              placeholder={t('Cfg_TwitchAdd')}
              aria-invalid={!!text.trim() && !handle}
              className={cn(inputClass, 'w-auto min-w-40 flex-1')}
            />
            <Button onClick={submit} disabled={!handle || list.includes(handle)}>
              {t('Cfg_Add')}
            </Button>
            {text.trim() && !handle && (
              <p role="alert" className="w-full text-small text-danger">
                {t('Cfg_TwitchWrong')}
              </p>
            )}
          </div>
        );
      }}
    />
  );
}

/** What counts when streams are chosen: the first one the most, a switched-off one not at all. */
export function OrderList({ setting, value, label, onChange }: ListProps) {
  const t = useText();
  const used = items(value);
  const all = [...used, ...(setting.choices ?? []).filter((item) => !used.includes(item))];
  const move = (item: string, by: number) => {
    const next = used.filter((other) => other !== item);
    next.splice(used.indexOf(item) + by, 0, item);
    onChange(next.join(','));
  };
  return (
    <ol aria-label={label} className="max-w-md rounded-card border border-border">
      {all.map((item) => {
        const place = used.indexOf(item);
        const name = t(`Cfg_Order_${item}` as 'Cfg_Order_language');
        return (
          <li key={item} className="flex min-h-11 items-center gap-2 border-border px-3 not-first:border-t">
            <label className={cn('flex min-h-11 flex-1 items-center gap-3', place < 0 && 'text-text-subtle')}>
              <input
                type="checkbox"
                checked={place >= 0}
                onChange={() =>
                  onChange((place < 0 ? [...used, item] : used.filter((other) => other !== item)).join(','))
                }
                className="size-4 accent-brand"
              />
              {name}
            </label>
            <IconButton label={t('Cfg_MoveUp', name)} disabled={place <= 0} onClick={() => move(item, -1)}>
              <Icon name="chevron" className="rotate-180" />
            </IconButton>
            <IconButton
              label={t('Cfg_MoveDown', name)}
              disabled={place < 0 || place === used.length - 1}
              onClick={() => move(item, 1)}
            >
              <Icon name="chevron" />
            </IconButton>
          </li>
        );
      })}
    </ol>
  );
}
