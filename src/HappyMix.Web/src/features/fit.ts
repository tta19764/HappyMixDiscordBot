import type { GhostEntry, PhasmophobiaGuide, Sighting } from '@/api/generated';

export type Mark = 'found' | 'none';
export type Marks = Record<string, Mark | undefined>;

export interface Contract {
  /** How many evidence the contract gives, 0–3. */
  count: number;
  /** Evidence a ghost can't hide is always among them. */
  forced: boolean;
}

/** All a player notes during a contract. */
export interface Notes {
  marks: Marks;
  difficulty: string;
  /** For a difficulty of one's own. */
  custom: Contract;
  /** Sightings by id. */
  seen: string[];
  /** Ghosts crossed out by hand. */
  crossed: string[];
}

export const noNotes: Notes = {
  marks: {},
  difficulty: 'professional',
  custom: { count: 3, forced: true },
  seen: [],
  crossed: [],
};

/** The contract as chosen, and every ghost judged by the notes: those that fit, the surest first, and the others. */
export function sort(guide: PhasmophobiaGuide, notes: Notes) {
  const preset = guide.difficulties.find(({ id }) => id === notes.difficulty);
  const contract = preset && notes.difficulty !== 'custom' ? { count: preset.evidence, forced: true } : notes.custom;
  const seen = guide.sightings.filter(({ id }) => notes.seen.includes(id));
  const fits = guide.ghosts.map((entry) => judge(entry, notes.marks, contract, seen));
  const stays = (fit: Fit) => fit.possible && !notes.crossed.includes(fit.entry.ghost.id);
  return {
    contract,
    possible: fits.filter(stays).toSorted((one, other) => one.left.length - other.left.length),
    out: fits.filter((fit) => !stays(fit)),
    useless: impossible(guide.ghosts, guide.evidence, notes.marks, contract, seen),
    touched: Object.values(notes.marks).some(Boolean) || notes.seen.length > 0 || notes.crossed.length > 0,
  };
}

/**
 * Why a ghost doesn't fit: it never shows a found evidence, always shows a missing one, the marks don't go together, or
 * it did something this ghost can't.
 */
export interface Reason {
  why: 'lacks' | 'has' | 'forced' | 'count' | 'seen';
  evidence?: string;
  /** What was seen that this ghost can't do. */
  sighting?: string;
}

export interface Fit {
  entry: GhostEntry;
  possible: boolean;
  /** Its evidence nobody marked yet that the contract can still show. */
  left: string[];
  /** Found evidence it explains. */
  matches: number;
  reason: Reason | null;
}

const marked = (marks: Marks, as: Mark) => Object.keys(marks).filter((id) => marks[id] === as);

/**
 * A ghost stays possible while some set of evidence the contract can show has everything found and nothing ruled out.
 * The sets come from the server, so its rules (forced evidence, The Mimic's extra orbs) aren't repeated here.
 */
export function judge(entry: GhostEntry, marks: Marks, { count, forced }: Contract, seen: Sighting[] = []): Fit {
  const found = marked(marks, 'found');
  const none = marked(marks, 'none');
  const { ghost } = entry;
  const sets = entry.shown.find((item) => item.count === count && item.forced === forced)?.sets ?? [];
  const fitting = sets.filter((set) => found.every((id) => set.includes(id)) && !none.some((id) => set.includes(id)));
  const own = [...ghost.evidence, ...ghost.extraEvidence.map(({ evidence }) => evidence)];
  const why = (): Reason => {
    const missing = found.find((id) => !own.includes(id));
    if (missing) return { why: 'lacks', evidence: missing };
    const always = none.find((id) => sets.every((set) => set.includes(id)));
    if (!always) return { why: 'count' };
    const kept = forced && count > 0 && count < 3 && ghost.forcedEvidence.includes(always);
    return { why: kept ? 'forced' : 'has', evidence: always };
  };
  const against = seen.find(({ rulesOut }) => rulesOut.includes(ghost.id));
  const possible = fitting.length > 0 && !against;
  return {
    entry,
    possible,
    left: possible ? ghost.evidence.filter((id) => !marks[id] && fitting.some((set) => set.includes(id))) : [],
    matches: found.filter((id) => own.includes(id)).length,
    reason: possible ? null : fitting.length > 0 ? { why: 'seen', sighting: against?.id } : why(),
  };
}

/** Evidence nobody marked yet that no possible ghost could show any more. */
export function impossible(
  entries: GhostEntry[],
  evidence: string[],
  marks: Marks,
  contract: Contract,
  seen: Sighting[] = [],
) {
  return evidence.filter(
    (id) => !marks[id] && !entries.some((entry) => judge(entry, { ...marks, [id]: 'found' }, contract, seen).possible),
  );
}

/** Ghosts that can show all of this evidence and have the text in their name or evidence. */
export function findGhosts(ghosts: GhostEntry[], text: string, wanted: string[], nameOf: (evidence: string) => string) {
  const part = text.trim().toLocaleLowerCase();
  return ghosts.filter(({ ghost }) => {
    const own = [...ghost.evidence, ...ghost.extraEvidence.map(({ evidence }) => evidence)];
    return (
      wanted.every((id) => own.includes(id)) &&
      [ghost.name, ...own.map(nameOf)].some((name) => name.toLocaleLowerCase().includes(part))
    );
  });
}
