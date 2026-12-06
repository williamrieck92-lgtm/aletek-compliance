// Inspection scoring. Rule from the example reports: score = Yes / (Yes + No); N/A excluded.
// A scored question left unanswered counts against the score (the Bundaberg example scores section 5 as 0/1
// with 5.3 blank). A section with nothing scorable shows N/A, not 0%.
// Improvement over the example: "Yes with action" is counted separately so 100% cannot hide open actions.

export interface ScoreQuestion {
  section_id: string; section_title: string; section_group: string; code: string; kind?: string; scored?: number | boolean;
  answer: 'Yes' | 'No' | 'N/A' | null; action_count?: number;
}

export interface ScoreLine {
  yes: number; no: number; na: number; unanswered: number; total: number; pct: number | null;
  yes_with_action: number; flagged: number; actions: number;
}

const empty = (): ScoreLine => ({ yes: 0, no: 0, na: 0, unanswered: 0, total: 0, pct: null, yes_with_action: 0, flagged: 0, actions: 0 });

function add(l: ScoreLine, q: ScoreQuestion) {
  l.actions += q.action_count ?? 0;
  if ((q.kind ?? 'question') !== 'question') return;
  if (q.answer === 'No') l.flagged++;
  if (q.answer === 'Yes' && (q.action_count ?? 0) > 0) l.yes_with_action++;
  if (q.scored === false || q.scored === 0) return;
  if (q.answer === 'Yes') { l.yes++; l.total++; }
  else if (q.answer === 'No') { l.no++; l.total++; }
  else if (q.answer === 'N/A') l.na++;
  else { l.unanswered++; l.total++; }
}

const finish = (l: ScoreLine) => { l.pct = l.total ? Math.round((l.yes / l.total) * 10000) / 100 : null; return l; };

export function score(questions: ScoreQuestion[]) {
  const overall = empty();
  const sections = new Map<string, ScoreLine & { id: string; title: string; group: string }>();
  const groups = new Map<string, ScoreLine & { group: string }>();
  for (const q of questions) {
    add(overall, q);
    if (!sections.has(q.section_id)) sections.set(q.section_id, { ...empty(), id: q.section_id, title: q.section_title, group: q.section_group });
    add(sections.get(q.section_id)!, q);
    if (!groups.has(q.section_group)) groups.set(q.section_group, { ...empty(), group: q.section_group });
    add(groups.get(q.section_group)!, q);
  }
  return {
    overall: finish(overall),
    sections: [...sections.values()].map(finish),
    groups: [...groups.values()].map(finish),
  };
}

export function formatScore(l: ScoreLine) {
  return l.pct === null ? 'N/A' : `${l.yes} / ${l.total} (${l.pct}%)`;
}
