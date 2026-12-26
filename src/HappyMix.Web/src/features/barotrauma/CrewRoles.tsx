import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Note } from '@/admin/parts';
import { type CrewRolesPage, saveCrewRoles } from '@/api/generated';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { useText } from '@/lib/useText';
import { Check, Field, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { crewParts, everyWish, planned, rolesInput, type Wishes, wishesOf } from './crew';

/** Which Discord role stands for each job. Nothing changes in Discord before it is saved. */
export function CrewRoles({ close }: { close: () => void }) {
  const { queries } = useServer();
  const query = useQuery(queries.crewRoles);
  // Drawn anew when the answer changes, so the choices start from what the server has.
  return (
    <Loaded query={query}>{(page) => <Editor key={JSON.stringify(page.jobs)} page={page} close={close} />}</Loaded>
  );
}

function Editor({ page, close }: { page: CrewRolesPage; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const [wishes, setWishes] = useState<Wishes>(() => wishesOf(page, (job) => t(`Baro_Job_${job}`)));
  const [deleteUnused, setDeleteUnused] = useState(false);
  const plan = planned(page, wishes);
  const save = useChange({
    refresh: crewParts,
    send: () =>
      saveCrewRoles({
        path: { guildId: server.id },
        body: rolesInput(wishes, deleteUnused && plan.canDelete),
        throwOnError: true,
      }),
    done: 'Baro_RolesSaved',
    after: close,
  });
  return (
    <Sheet
      open
      onOpenChange={(open) => open || close()}
      title={t('Baro_Roles')}
      description={t('Baro_RolesLead')}
      footer={
        <Button
          variant="primary"
          className="w-full"
          busy={save.isPending}
          disabled={!page.canManage || !plan.changed || plan.wrong}
          onClick={() => save.mutate()}
        >
          {t('Plan_Save')}
        </Button>
      }
    >
      <div className="space-y-5">
        {!page.canManage && <Note tone="warn">{t('Role_Block_noRight')}</Note>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setWishes(everyWish(wishes, 'new', page))}>{t('Baro_AllNew')}</Button>
          <Button onClick={() => setWishes(everyWish(wishes, 'off', page))}>{t('Baro_AllOff')}</Button>
        </div>
        {page.jobs.map(({ job, color, roleId }) => {
          const wish = wishes[job];
          const set = (next: Partial<typeof wish>) => setWishes({ ...wishes, [job]: { ...wish, ...next } });
          const role = page.choices.find(({ id }) => id === wish.role);
          return (
            <div key={job} className="space-y-2 border-l-4 pl-3" style={{ borderColor: color }}>
              <Field label={t(`Baro_Job_${job}`)}>
                <select
                  aria-label={t('Baro_RoleFor', t(`Baro_Job_${job}`))}
                  value={wish.role}
                  onChange={(event) => set({ role: event.target.value })}
                  className={inputClass}
                >
                  <option value="off">{t('Baro_RoleOff')}</option>
                  <option value="new">{t('Baro_RoleNew')}</option>
                  {roleId && !page.choices.some(({ id }) => id === roleId) && <option value={roleId}>{roleId}</option>}
                  {page.choices.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
              {wish.role === 'new' && (
                <input
                  aria-label={`${t('Baro_RoleName')}: ${t(`Baro_Job_${job}`)}`}
                  value={wish.name}
                  maxLength={100}
                  onChange={(event) => set({ name: event.target.value })}
                  className={inputClass}
                />
              )}
              {!!role?.channels && <p className="text-caption text-warn">{t('Baro_RoleChannels')}</p>}
            </div>
          );
        })}
        <section className="rounded-card bg-surface-2 p-3 text-small" aria-live="polite">
          <h3 className="mb-1 font-semibold">{t('Baro_Will')}</h3>
          {plan.make.length > 0 && <p>{t('Baro_WillMake', format.list(plan.make))}</p>}
          {plan.use.length > 0 && <p>{t('Baro_WillUse', format.list(plan.use))}</p>}
          {plan.stop.length > 0 && <p>{t('Baro_WillStop', format.list(plan.stop))}</p>}
          {!plan.changed && <p className="text-text-muted">{t('Baro_WillNothing')}</p>}
        </section>
        {plan.canDelete && (
          <Check
            label={t('Baro_DeleteUnused')}
            checked={deleteUnused}
            onChange={(event) => setDeleteUnused(event.target.checked)}
          />
        )}
      </div>
    </Sheet>
  );
}
