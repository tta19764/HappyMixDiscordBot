import { useState } from 'react';
import { type LineupPosition, saveLineupPosition } from '@/api/generated';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { useText } from '@/lib/useText';
import { Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { refresh } from './Library';
import { nameFields } from './shapes';

/** Other names for a place; where it is on the map stays. */
export function RenameSheet({
  map,
  position,
  close,
}: {
  map: string;
  position: LineupPosition;
  /** With the English name it has now, when it was saved. */
  close: (name?: string) => void;
}) {
  const t = useText();
  const { server } = useServer();
  const [names, setNames] = useState({
    name: position.name,
    nameUk: position.nameUk ?? '',
    nameRu: position.nameRu ?? '',
  });
  const save = useChange({
    refresh,
    send: () =>
      saveLineupPosition({
        path: { guildId: server.id, map },
        body: { ...names, original: position.name, shape: position.shape },
        throwOnError: true,
      }),
    done: 'Ln_SpotSaved',
    after: () => close(names.name.trim()),
  });
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && close()}
      title={t('Ln_RenameTitle', position.label)}
      description={t('Ln_RenameBody')}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        {nameFields.map(([key, language]) => (
          <Field key={key} label={language} hint={key !== 'name' && t('Ln_Optional')}>
            <input
              value={names[key]}
              maxLength={40}
              required={key === 'name'}
              autoComplete="off"
              onChange={(event) => setNames({ ...names, [key]: event.target.value })}
              className={inputClass}
            />
          </Field>
        ))}
        <div className="flex gap-2">
          <Button
            type="submit"
            variant="primary"
            className="flex-1"
            busy={save.isPending}
            disabled={!names.name.trim()}
          >
            {t('Plan_Save')}
          </Button>
          <Button onClick={() => close()}>{t('Cancel')}</Button>
        </div>
      </form>
    </Sheet>
  );
}
