import type { CrewJob, CrewMember, CrewPage, CrewRolesInput, CrewRolesPage } from '@/api/generated';

/** What choosing a job changes: roles are on profiles and in the lists of members too. */
export const crewParts = [['barotrauma'], ['cards'], ['members'], ['roles']];

export const jobs: CrewJob[] = ['captain', 'engineer', 'mechanic', 'securityOfficer', 'medicalDoctor', 'assistant'];

/** A crew can do without an assistant. */
export const posts: CrewJob[] = jobs.filter((job) => job !== 'assistant');

/** What the job's scene is called in looks/effects.ts. */
export const sceneOf = (job: CrewJob) => `job-${job}`;

/** Another job after those someone has, or without one they had; null when they have enough of them. */
export function picked(mine: CrewJob[], job: CrewJob, most: number): CrewJob[] | null {
  if (mine.includes(job)) return mine.filter((other) => other !== job);
  return mine.length >= most ? null : [...mine, job];
}

/** The page after someone chose their jobs. */
export const withJobs =
  (userId: string, mine: CrewJob[]) =>
  (page: CrewPage): CrewPage => {
    const at = page.people.findIndex((person) => person.userId === userId);
    const others = page.people.filter((person) => person.userId !== userId);
    return {
      ...page,
      mine,
      people: mine.length === 0 ? others : others.toSpliced(at < 0 ? others.length : at, 0, { userId, jobs: mine }),
    };
  };

/** Who plays a job first, and who can stand in. */
export const playersOf = (people: CrewMember[], job: CrewJob) => ({
  first: people.filter(({ jobs: [main] }) => main === job).map(({ userId }) => userId),
  spare: people.filter(({ jobs: [, ...rest] }) => rest.includes(job)).map(({ userId }) => userId),
});

/**
 * A job for everyone out of those they like, so that as few posts as possible stay empty and, among such crews, people
 * play what they like most. Looks at every set of posts that can be filled, person by person.
 */
export function crewFor(people: CrewMember[]) {
  let crews = new Map<number, { cost: number; chosen: CrewJob[] }>([[0, { cost: 0, chosen: [] }]]);
  for (const person of people) {
    const next: typeof crews = new Map();
    for (const [filled, { cost, chosen }] of crews)
      person.jobs.forEach((job, liked) => {
        const post = posts.indexOf(job);
        const now = post < 0 ? filled : filled | (1 << post);
        const total = cost + liked;
        const known = next.get(now);
        if (!known || total < known.cost) next.set(now, { cost: total, chosen: [...chosen, job] });
      });
    crews = next;
  }
  const count = (filled: number) => posts.filter((_, post) => filled & (1 << post)).length;
  const [best] = [...crews].toSorted(([a, one], [b, other]) => count(b) - count(a) || one.cost - other.cost);
  const chosen = best?.[1].chosen ?? [];
  return {
    crew: jobs.map((job) => ({ job, people: people.filter((_, at) => chosen[at] === job).map((one) => one.userId) })),
    missing: posts.filter((job) => !chosen.includes(job)),
  };
}

/** What an administrator wants for a job: no role, a new one, or the id of one that is there. */
export interface Wish {
  role: 'off' | 'new' | (string & {});
  name: string;
}
export type Wishes = Record<CrewJob, Wish>;

export const wishesOf = (page: CrewRolesPage, nameOf: (job: CrewJob) => string) =>
  Object.fromEntries(page.jobs.map(({ job, roleId }) => [job, { role: roleId ?? 'off', name: nameOf(job) }])) as Wishes;

export const everyWish = (wishes: Wishes, role: 'off' | 'new', page: CrewRolesPage) =>
  Object.fromEntries(
    page.jobs.map(({ job, roleId }) => [
      job,
      // A job that has a role already doesn't need another one.
      { ...wishes[job], role: role === 'new' && roleId ? roleId : role },
    ]),
  ) as Wishes;

/** What saving would do in Discord, to show before it happens. */
export function planned(page: CrewRolesPage, wishes: Wishes) {
  const changed = page.jobs.filter(({ job, roleId }) => wishes[job].role !== (roleId ?? 'off'));
  const nameOf = (id: string) => page.choices.find((role) => role.id === id)?.name ?? id;
  const kept = Object.values(wishes).map(({ role }) => role);
  const dropped = changed.filter(({ roleId }) => roleId && !kept.includes(roleId));
  return {
    changed: changed.length > 0,
    make: changed.filter(({ job }) => wishes[job].role === 'new').map(({ job }) => wishes[job].name.trim()),
    use: changed
      .map(({ job }) => wishes[job].role)
      .filter((role) => role !== 'new' && role !== 'off')
      .map(nameOf),
    stop: dropped.map(({ roleId }) => nameOf(roleId as string)),
    /** Some of those that stop were made by HappyMix, so it can delete them. */
    canDelete: dropped.some(({ made }) => made),
    /** A role stands for one job only, and a new one needs a name. */
    wrong:
      kept.some((role, at) => role !== 'off' && role !== 'new' && kept.indexOf(role) !== at) ||
      Object.values(wishes).some(({ role, name }) => role === 'new' && !name.trim()),
  };
}

export const rolesInput = (wishes: Wishes, deleteUnused: boolean): CrewRolesInput => ({
  jobs: jobs.map((job) => {
    const { role, name } = wishes[job];
    return {
      job,
      roleId: role === 'off' || role === 'new' ? null : role,
      newName: role === 'new' ? name.trim() : null,
    };
  }),
  deleteUnused,
});
