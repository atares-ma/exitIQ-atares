// Answer logic for the questions with their own options (Q03, the merged
// Q03/Q04) and the multiple-choice question Q16 (Excel "FINAL Einrichtung und
// App", rows 7 to 10). Pure functions, shared by the app and the report function.

import { QUESTION_BY_ID } from './catalogue';
import type { Answer, AnswerMap, Points, QuestionDef } from './types';

/**
 * Q16: answer 1 = 0, answer 6 = 100, answers 2 to 4 take the value of the KPI
 * follow-up, answer 5 the value of the digitalisation follow-up. `score` is
 * the higher value (counts for the score), `worst` the lower one (counts for
 * the knock-out check of the master score). Null while a needed follow-up is open.
 */
export function multiResult(q: QuestionDef, a: Pick<Answer, 'choices' | 'follows'> | undefined): { score: Points; worst: Points } | null {
  if (!q.multi || !a?.choices?.length) return null;
  if (a.choices.includes(q.multi.exclusive)) return { score: 0, worst: 0 };
  const values: Points[] = [];
  for (const key of a.choices) {
    const o = q.multi.options.find((x) => x.key === key);
    if (!o) continue;
    if (o.points != null) values.push(o.points);
    else if (o.follow) {
      const v = a.follows?.[o.follow];
      if (v == null) return null;
      values.push(v);
    }
  }
  if (!values.length) return null;
  return { score: Math.max(...values) as Points, worst: Math.min(...values) as Points };
}

/** Follow-up questions a multiple-choice answer currently needs. */
export function neededFollows(q: QuestionDef, choices: string[] | null | undefined): ('kpi' | 'digital')[] {
  if (!q.multi || !choices?.length || choices.includes(q.multi.exclusive)) return [];
  const keys = new Set(q.multi.options.filter((o) => choices.includes(o.key) && o.follow).map((o) => o.follow!));
  return (['kpi', 'digital'] as const).filter((k) => keys.has(k));
}

/** Points that count for the knock-out check: for Q16 the worse of the two follow-ups. */
export function knockoutPoints(q: QuestionDef, a: Answer | undefined): Points | null {
  if (!a || a.status !== 'substantive' || a.points == null || a.requiresReconfirmation || a.inactiveSince) return null;
  if (q.multi) return multiResult(q, a)?.worst ?? null;
  return a.points;
}

/**
 * Catalogue 3.0: Q04 and Q31 are gone, Q16 is a new question. Answers given to
 * the old wording are dropped (the user answers once more); an old Q03 answer
 * is kept and mapped to the matching new option where it is unambiguous.
 */
export function migrateAnswers(answers: AnswerMap): AnswerMap {
  const out: AnswerMap = {};
  for (const [id, a] of Object.entries(answers ?? {})) {
    if (id === 'Q04' || id === 'Q31') continue;
    const q = QUESTION_BY_ID[id];
    if (!q) continue;
    // Feedback round 2: these questions no longer offer a separate status option.
    if (q.naAllowed && (a.status === 'clarify' || a.status === 'lookup')) continue;
    if (q.multi && a.status === 'substantive' && !a.choices?.length) continue;
    if (q.options && a.status === 'substantive' && !a.choice) {
      const match = q.options.filter((o) => o.points === a.points);
      if (match.length !== 1) continue;
      out[id] = { ...a, choice: match[0].key };
      continue;
    }
    out[id] = a;
  }
  return out;
}

const FOLLOW_LABEL: Record<Points, string> = { 100: 'Ja', 50: 'Wird derzeit eingeführt', 0: 'Nein' };

/** Text of a substantive answer: the chosen statement, option or options (with follow-ups). */
export function answerLabel(q: QuestionDef, anchors: [string, string, string], a: Answer): string {
  if (q.options && a.choice) return q.options.find((o) => o.key === a.choice)?.label ?? anchors[(a.points ?? 0) / 50];
  if (q.multi && a.choices?.length) {
    const m = q.multi;
    const picked = m.options.filter((o) => a.choices!.includes(o.key)).map((o) => o.label).join(' · ');
    const fu = (['kpi', 'digital'] as const).filter((k) => a.follows?.[k] != null).map((k) => `${m.follows[k]} ${FOLLOW_LABEL[a.follows![k]!]}`);
    return [picked, ...fu].join(' · ');
  }
  return anchors[(a.points ?? 0) / 50];
}

/** Target statement (100 points) for the task text. */
export function targetLabel(q: QuestionDef, anchors: [string, string, string]): string {
  if (q.options) return q.options.find((o) => o.points === 100)?.label ?? anchors[2];
  return anchors[2];
}
