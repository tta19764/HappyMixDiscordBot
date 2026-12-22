import type { GhostEntry } from '@/api/generated';

export type Mark = 'found' | 'none';
export type Marks = Record<string, Mark | undefined>;

export interface Contract {
  /** How many evidence the contract gives, 0–3. */
  count: number;
  /** Evidence a ghost can't hide is always among them. */
  forced: boolean;
}

/** Why a ghost doesn't fit: it never shows a found evidence, always shows a missing one, or the marks don't go together. */
export interface Reason {
  why: 'lacks' | 'has' | 'forced' | 'count';
  evidence?: string;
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
export function judge(entry: GhostEntry, marks: Marks, { count, forced }: Contract): Fit {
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
  const possible = fitting.length > 0;
  return {
    entry,
    possible,
    left: possible ? ghost.evidence.filter((id) => !marks[id] && fitting.some((set) => set.includes(id))) : [],
    matches: found.filter((id) => own.includes(id)).length,
    reason: possible ? null : why(),
  };
}

/** Evidence nobody marked yet that no possible ghost could show any more. */
export function impossible(entries: GhostEntry[], evidence: string[], marks: Marks, contract: Contract) {
  return evidence.filter(
    (id) => !marks[id] && !entries.some((entry) => judge(entry, { ...marks, [id]: 'found' }, contract).possible),
  );
}
