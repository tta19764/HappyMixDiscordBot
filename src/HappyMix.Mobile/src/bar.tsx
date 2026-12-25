import { useQuery } from '@tanstack/react-query';
import { saveBar } from '@/api/generated';
import { barPages, chosenPages, putInBar } from '@/shell/bar';
import { areasFor, type Page } from '@/shell/nav';
import { useChange } from './changes';
import { Select } from './pickers';
import { useServer, useText } from './server';
import { Button, Sheet, Txt } from './ui';

/** The bar at the bottom, the same one as on the site. */
export function useBar() {
  const { server, session, queries } = useServer();
  const { data, isPending } = useQuery(queries.bar);
  const save = useChange<string[]>({
    send: (body) => saveBar({ path: { guildId: server.id }, body, throwOnError: true }),
    show: (next, set) => set(queries.bar, () => next),
    parts: [['bar']],
  });
  const areas = areasFor(server.id, server.administrator, session.botOwner);
  const all = barPages(server.id, areas);
  return { areas, all, ready: !isPending, pages: chosenPages(data ?? [], all), save };
}

/** What waits on a page of the menu. */
export function useWaiting() {
  const { queries } = useServer();
  const { data: counts } = useQuery(queries.navigation);
  const { data: needs } = useQuery(queries.needs);
  return ({ icon }: Page) =>
    ({
      events: needs?.invitations.length,
      votes: needs?.votes.length,
      groups: counts?.groups,
      newcomer: counts?.admin,
    })[icon as string] ?? 0;
}

/** Which page is in which place of the bar. */
export function ChooseBar({ open, close }: { open: boolean; close: () => void }) {
  const t = useText();
  const { all, pages, save } = useBar();
  const keys = pages.map((page) => page.key);
  const options = all.map((page) => ({ value: page.key, label: t(page.label) }));
  return (
    <Sheet open={open} close={close} title={t('Bar_Title')}>
      <Txt size="small" tone="muted">
        {t('Bar_Hint')}
      </Txt>
      {pages.map((chosen, place) => (
        <Select
          // biome-ignore lint/suspicious/noArrayIndexKey: A place stays the same place whatever page is in it.
          key={place}
          label={t('Bar_Place', place + 1)}
          value={chosen.key}
          options={options}
          onChange={(key) => !save.isPending && save.mutate(putInBar(keys, place, key))}
        />
      ))}
      <Button disabled={save.isPending} onPress={() => save.mutate([])}>
        {t('EditHome_Reset')}
      </Button>
      <Button onPress={close}>{t('Close')}</Button>
    </Sheet>
  );
}
