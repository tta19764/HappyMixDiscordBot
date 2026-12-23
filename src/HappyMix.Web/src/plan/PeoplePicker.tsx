import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { useServer } from '@/shell/ServerContext';
import { Choice, inputClass } from './parts';

/** Members to choose from, the chosen first, with a search for bigger servers. */
export function PeoplePicker({
  value,
  onChange,
  max,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  max: number;
}) {
  const t = useText();
  const { session, queries } = useServer();
  const { data: people } = useQuery(queries.people);
  const [text, setText] = useState('');
  const others = [...(people?.values() ?? [])]
    .filter((person) => person.id !== session.userId)
    .toSorted((a, b) => a.name.localeCompare(b.name));
  const search = text.trim().toLocaleLowerCase();
  const found = others.filter((person) => person.name.toLocaleLowerCase().includes(search));
  return (
    <div className="space-y-3">
      {others.length > 8 && (
        <input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label={t('Plan_FindPeople')}
          placeholder={t('Plan_FindPeople')}
          className={inputClass}
        />
      )}
      <ul className="grid max-h-96 grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2 overflow-y-auto overscroll-contain p-0.5">
        {found.map((person) => {
          const chosen = value.includes(person.id);
          return (
            <li key={person.id}>
              <Choice
                aria-pressed={chosen}
                disabled={!chosen && value.length >= max}
                onClick={() => onChange(chosen ? value.filter((id) => id !== person.id) : [...value, person.id])}
                className="disabled:opacity-45"
              >
                <Avatar id={person.id} name={person.name} url={person.avatarUrl} />
                <PersonName id={person.id} className="flex-1" />
                {chosen && <Icon name="check" className="size-4 text-brand" />}
              </Choice>
            </li>
          );
        })}
      </ul>
      {found.length === 0 && people && <p className="text-text-muted">{t('Search_None')}</p>}
    </div>
  );
}
