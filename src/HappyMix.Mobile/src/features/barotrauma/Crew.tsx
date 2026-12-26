import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { type CrewJob, type CrewPage, type CrewRolesPage, saveCrewRoles, setMyJobs } from '@/api/generated';
import {
  crewFor,
  crewParts,
  everyWish,
  picked,
  planned,
  playersOf,
  rolesInput,
  sceneOf,
  type Wishes,
  wishesOf,
  withJobs,
} from '@/features/barotrauma/crew';
import { useChange } from '../../changes';
import { Blend, Effect, Moves } from '../../looks';
import { Select } from '../../pickers';
import { RoleDot } from '../../roles/parts';
import { useServer, useText } from '../../server';
import { useColors } from '../../theme';
import { Avatars, Badge, Button, Card, Icon, Input, Loaded, Picture, Sheet, Toggle, Txt, useToast } from '../../ui';

/** Who plays which job on the submarine, and which posts are still empty. */
export function Crew() {
  const t = useText();
  const toast = useToast();
  const { server, session, queries } = useServer();
  const query = useQuery(queries.crew);
  const [roles, setRoles] = useState(false);
  const choose = useChange<CrewJob[]>({
    parts: crewParts,
    send: async (jobs) => {
      const { data } = await setMyJobs({ path: { guildId: server.id }, body: { jobs }, throwOnError: true });
      if (data === 'failed') toast({ text: t('Baro_RoleFailed'), bad: true });
    },
    show: (jobs, set) => set(queries.crew, withJobs(session.userId, jobs)),
  });
  return (
    <Loaded query={query}>
      {(page) => (
        <>
          <Txt tone="muted">{t('Baro_PickLead', page.mostJobs)}</Txt>
          {page.jobs.map(({ job }) => (
            <Job
              key={job}
              job={job}
              page={page}
              onPick={() => {
                const next = picked(page.mine, job, page.mostJobs);
                if (next) choose.mutate(next);
                else toast({ text: t('Baro_Full', page.mostJobs), bad: true });
              }}
            />
          ))}
          {session.language === 'uk' && (
            <Txt size="caption" tone="subtle">
              {t('Baro_OwnNames')}
            </Txt>
          )}
          <Tonight page={page} />
          {server.administrator && (
            <Button icon="shield" onPress={() => setRoles(true)}>
              {t('Baro_Roles')}
            </Button>
          )}
          <Sheet open={roles} close={() => setRoles(false)} title={t('Baro_Roles')}>
            {roles && <Roles close={() => setRoles(false)} />}
          </Sheet>
        </>
      )}
    </Loaded>
  );
}

const white = '#ffffff';

function Job({ job, page, onPick }: { job: CrewJob; page: CrewPage; onPick: () => void }) {
  const t = useText();
  const colors = useColors();
  const { person } = useServer();
  const name = t(`Baro_Job_${job}`);
  const { first, spare } = playersOf(page.people, job);
  const place = page.mine.indexOf(job) + 1;
  const names = (ids: string[]) => ids.map((id) => person(id).name).join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: place > 0 }}
      accessibilityLabel={place > 0 ? t('Baro_Mine', name, place) : t('Baro_Pick', name)}
      accessibilityHint={t(`Baro_Duty_${job}`)}
      onPress={onPick}
      style={{
        height: 196,
        borderRadius: 10,
        borderWidth: place > 0 ? 2 : 1,
        borderColor: place > 0 ? colors.brand : colors.border,
        backgroundColor: '#050b10',
        overflow: 'hidden',
      }}
    >
      <Moves style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
        <Effect look={sceneOf(job)} />
      </Moves>
      <View style={{ position: 'absolute', right: 0, bottom: 0, left: 0, height: '75%', overflow: 'hidden' }}>
        <Blend down colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.5)', 'rgba(0,0,0,0.85)']} />
      </View>
      <View
        style={{
          position: 'absolute',
          top: 12,
          right: 12,
          minWidth: 30,
          minHeight: 30,
          paddingHorizontal: 10,
          borderRadius: 15,
          borderWidth: 1,
          borderColor: place > 0 ? colors.brand : 'rgba(255,255,255,0.5)',
          backgroundColor: place > 0 ? colors.brand : 'rgba(0,0,0,0.45)',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {place > 0 ? (
          <Txt size="small" bold style={{ color: colors.brandInk }}>
            {place === 1 ? `1 · ${t('Baro_Main')}` : place}
          </Txt>
        ) : (
          <Icon name="plus" size={16} color={white} />
        )}
      </View>
      <View style={{ flex: 1, justifyContent: 'flex-end', padding: 14, gap: 4 }}>
        <Txt size="heading" style={{ color: white }}>
          {name}
        </Txt>
        <Txt size="small" lines={2} style={{ color: 'rgba(255,255,255,0.8)' }}>
          {t(`Baro_Duty_${job}`)}
        </Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 }}>
          {first.length > 0 && <Avatars ids={first} />}
          <View style={{ flex: 1 }}>
            <Txt size="small" lines={1} style={{ color: first.length > 0 ? white : '#fde68a' }}>
              {first.length > 0 ? names(first) : t('Baro_Nobody')}
            </Txt>
            {spare.length > 0 && (
              <Txt size="caption" lines={1} style={{ color: 'rgba(255,255,255,0.7)' }}>
                {t('Baro_StandIn', names(spare))}
              </Txt>
            )}
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/** Puts a crew together from the people who play now. */
function Tonight({ page }: { page: CrewPage }) {
  const t = useText();
  const colors = useColors();
  const { person } = useServer();
  const [away, setAway] = useState<string[]>([]);
  const { crew, missing } = crewFor(page.people.filter(({ userId }) => !away.includes(userId)));
  return (
    <Card style={{ gap: 12 }}>
      <Txt size="heading">{t('Baro_Tonight')}</Txt>
      <Txt tone="muted">{t(page.people.length === 0 ? 'Baro_TonightEmpty' : 'Baro_TonightLead')}</Txt>
      {page.people.length > 0 && (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {page.people.map(({ userId }) => {
              const plays = !away.includes(userId);
              const { name, avatarUrl } = person(userId);
              return (
                <Pressable
                  key={userId}
                  accessibilityRole="checkbox"
                  accessibilityLabel={name}
                  accessibilityState={{ checked: plays }}
                  onPress={() => setAway(plays ? [...away, userId] : away.filter((id) => id !== userId))}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    minHeight: 44,
                    paddingHorizontal: 10,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: plays ? colors.brand : colors.border,
                    opacity: plays ? 1 : 0.55,
                  }}
                >
                  <Picture id={userId} name={name} url={avatarUrl} size={24} />
                  <Txt size="small">{name}</Txt>
                </Pressable>
              );
            })}
          </View>
          {crew.map(({ job, people }) => (
            <View key={job} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 28 }}>
              <RoleDot color={page.jobs.find((row) => row.job === job)?.color ?? null} />
              <Txt tone="muted" style={{ width: 130 }}>
                {t(`Baro_Job_${job}`)}
              </Txt>
              {people.length === 0 && missing.includes(job) ? (
                <Badge tone="warn">{t('Baro_Empty')}</Badge>
              ) : (
                <Txt bold style={{ flex: 1 }}>
                  {people.length > 0 ? people.map((id) => person(id).name).join(', ') : '–'}
                </Txt>
              )}
            </View>
          ))}
          <Txt bold tone={missing.length > 0 ? 'warn' : 'mint'}>
            {missing.length > 0
              ? t('Baro_Missing', missing.map((job) => t(`Baro_Job_${job}`)).join(', '))
              : t('Baro_Ready')}
          </Txt>
        </>
      )}
    </Card>
  );
}

function Roles({ close }: { close: () => void }) {
  const { queries } = useServer();
  const query = useQuery(queries.crewRoles);
  return (
    <Loaded query={query}>{(page) => <Editor key={JSON.stringify(page.jobs)} page={page} close={close} />}</Loaded>
  );
}

/** Which Discord role stands for each job. Nothing changes in Discord before it is saved. */
function Editor({ page, close }: { page: CrewRolesPage; close: () => void }) {
  const t = useText();
  const colors = useColors();
  const { server } = useServer();
  const [wishes, setWishes] = useState<Wishes>(() => wishesOf(page, (job) => t(`Baro_Job_${job}`)));
  const [deleteUnused, setDeleteUnused] = useState(false);
  const plan = planned(page, wishes);
  const save = useChange({
    parts: crewParts,
    send: () =>
      saveCrewRoles({
        path: { guildId: server.id },
        body: rolesInput(wishes, deleteUnused && plan.canDelete),
        throwOnError: true,
      }),
    done: () => t('Baro_RolesSaved'),
    after: close,
  });
  return (
    <>
      <Txt tone="muted">{t('Baro_RolesLead')}</Txt>
      {!page.canManage && <Txt tone="warn">{t('Role_Block_noRight')}</Txt>}
      <Button onPress={() => setWishes(everyWish(wishes, 'new', page))}>{t('Baro_AllNew')}</Button>
      <Button onPress={() => setWishes(everyWish(wishes, 'off', page))}>{t('Baro_AllOff')}</Button>
      {page.jobs.map(({ job, color, roleId }) => {
        const wish = wishes[job];
        const name = t(`Baro_Job_${job}`);
        const set = (next: Partial<typeof wish>) => setWishes({ ...wishes, [job]: { ...wish, ...next } });
        const kept = roleId && !page.choices.some(({ id }) => id === roleId) ? [{ value: roleId, label: roleId }] : [];
        return (
          <View key={job} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <RoleDot color={color} />
              <Txt bold>{name}</Txt>
            </View>
            <View style={{ flexDirection: 'row' }}>
              <Select
                label={t('Baro_RoleFor', name)}
                value={wish.role}
                options={[
                  { value: 'off', label: t('Baro_RoleOff') },
                  { value: 'new', label: t('Baro_RoleNew') },
                  ...kept,
                  ...page.choices.map((role) => ({
                    value: role.id,
                    label: role.name,
                    hint: role.channels > 0 ? t('Baro_RoleChannels') : undefined,
                    before: <RoleDot color={role.color} />,
                  })),
                ]}
                onChange={(role) => set({ role })}
              />
            </View>
            {wish.role === 'new' && (
              <Input
                label={t('Baro_RoleName')}
                value={wish.name}
                maxLength={100}
                onChangeText={(text) => set({ name: text })}
              />
            )}
          </View>
        );
      })}
      <View style={{ gap: 4, padding: 12, borderRadius: 8, backgroundColor: colors.surface2 }}>
        <Txt bold>{t('Baro_Will')}</Txt>
        {plan.make.length > 0 && <Txt size="small">{t('Baro_WillMake', plan.make.join(', '))}</Txt>}
        {plan.use.length > 0 && <Txt size="small">{t('Baro_WillUse', plan.use.join(', '))}</Txt>}
        {plan.stop.length > 0 && <Txt size="small">{t('Baro_WillStop', plan.stop.join(', '))}</Txt>}
        {!plan.changed && (
          <Txt size="small" tone="muted">
            {t('Baro_WillNothing')}
          </Txt>
        )}
      </View>
      {plan.canDelete && <Toggle label={t('Baro_DeleteUnused')} value={deleteUnused} onChange={setDeleteUnused} />}
      <Button
        kind="primary"
        busy={save.isPending}
        disabled={!page.canManage || !plan.changed || plan.wrong}
        onPress={() => save.mutate()}
      >
        {t('Plan_Save')}
      </Button>
    </>
  );
}
