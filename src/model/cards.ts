// Display data for the three value cards (R2-09). Presentation only: the
// value, the 80 % rule and the ranges come unchanged from scoring.ts.

import { QUESTION_BY_ID } from './catalogue';
import { isAutoAnswered } from './routing';
import { DISPLAY_COVERAGE_MIN, isKnown, type DimensionResult, type ScoreResult } from './scoring';
import type { AnswerMap, AssessmentContext, DomainKey } from './types';

export interface AreaLine {
  key: DomainKey;
  name: string;
  answered: number;
  total: number;
  /** Rounded area value, only when the card has a value and at least 80 % of the area's questions are answered. */
  value: number | null;
}

export interface CardData {
  /** Questions the user sees in this dimension (automatic ones not counted). */
  answered: number;
  total: number;
  /**
   * R2-16: "Der Wert erscheint nach rund N beantworteten Fragen", N = 80 % of
   * the card's questions, rounded up. Approximate by design: the 80 % rule
   * applies to weights. Null when the card has a value or only waits for a
   * contradiction to be resolved.
   */
  valueFrom: number | null;
  /** Open questions in this card, in chapter order. */
  openIds: string[];
  /** Contradicting answers (R2-02). */
  contradictedIds: string[];
  /** True when the value is missing only because of the contradiction. */
  blockedByContradiction: boolean;
  areas: AreaLine[];
}

export function cardData(d: DimensionResult, score: ScoreResult, ctx: AssessmentContext, answers: AnswerMap): CardData {
  const contradiction = d.reasons.find((r) => r.kind === 'contradiction');
  const contradictedIds = contradiction?.kind === 'contradiction' ? contradiction.ids : [];
  const shown = score.applicable.filter((q) => q.domain[0] === d.key && !isAutoAnswered(q.id, ctx));
  const given = (id: string) => isKnown(answers[id]); // a contradicting answer is still an answer the user gave
  const answered = shown.filter((q) => given(q.id)).length;

  const blocked = d.displayIndex == null && contradictedIds.length > 0 && d.coverage + d.contradictedCoverage + 1e-9 >= DISPLAY_COVERAGE_MIN;
  const valueFrom = d.displayIndex == null && !blocked && shown.length ? Math.ceil(shown.length * DISPLAY_COVERAGE_MIN - 1e-9) : null;

  const areas: AreaLine[] = d.domains.map((m) => {
    const qs = shown.filter((q) => q.domain === m.key);
    const a = qs.filter((q) => given(q.id)).length;
    const enough = qs.length > 0 && a / qs.length >= 0.8 - 1e-9;
    return {
      key: m.key, name: m.name, answered: a, total: qs.length,
      value: d.displayIndex != null && enough && m.index != null ? Math.round(m.index) : null,
    };
  }).filter((x) => x.total > 0 || x.value != null);

  return {
    answered, total: shown.length, valueFrom, openIds: d.openIds, contradictedIds,
    blockedByContradiction: blocked,
    areas,
  };
}

/** "Ziele des Verkaufs, Wege für den Verkauf" */
export const namesOf = (ids: string[]) => ids.map((id) => QUESTION_BY_ID[id].name).join(', ');
