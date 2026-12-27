import { useState } from 'react';
import { type LineupPosition, saveLineupPosition } from '@/api/generated';
import { nameFields } from '@/features/lineups/shapes';
import { useChange } from '../../changes';
import { useServer, useText } from '../../server';
import { Button, Input, Sheet, Txt } from '../../ui';
import { parts } from './Lineups';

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
    parts,
    send: () =>
      saveLineupPosition({
        path: { guildId: server.id, map },
        body: { ...names, original: position.name, shape: position.shape },
        throwOnError: true,
      }),
    done: () => t('Ln_SpotSaved'),
    after: () => close(names.name.trim()),
  });
  return (
    <Sheet open close={() => close()} title={t('Ln_RenameTitle', position.label)}>
      <Txt tone="muted">{t('Ln_RenameBody')}</Txt>
      {nameFields.map(([key, language]) => (
        <Input
          key={key}
          label={language}
          hint={key === 'name' ? undefined : t('Ln_Optional')}
          value={names[key]}
          maxLength={40}
          onChangeText={(value) => setNames({ ...names, [key]: value })}
        />
      ))}
      <Button kind="primary" busy={save.isPending} disabled={!names.name.trim()} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
      <Button onPress={() => close()}>{t('Cancel')}</Button>
    </Sheet>
  );
}
