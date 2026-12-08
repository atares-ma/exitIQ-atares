// Master score: overall assessment of transaction readiness (Excel "FINAL
// Masterscore"). Uses the app's scores unchanged and only adds the three
// levels and the cap from knock-out questions.

import { knockoutPoints } from './answers';
import type { ScoreResult } from './scoring';
import type { AnswerMap } from './types';

/** Thresholds (working values from FINAL Masterscore, still to be confirmed). */
export const MASTER_THRESHOLDS = {
  /** Minimum overall score for level 1. */ S1: 75,
  /** Minimum of every domain for level 1. */ S2: 50,
  /** Minimum overall score for level 2. */ S3: 50,
  /** Minimum of every domain for level 2. */ S4: 30,
  /** Knock-out questions at 50 % from which the result is always level 3. */ K1: 3,
};

export type MasterLevel = 1 | 2 | 3;

export const MASTER_LABEL: Record<MasterLevel, string> = {
  1: 'Transaktionsbereit',
  2: 'Transaktionsbereit in 3 bis 12 Monaten',
  3: 'Transaktionsbereit in 12 bis 36 Monaten',
};

export interface MasterScore {
  level: MasterLevel;
  label: string;
  /** Overall score: mean of the three values (assumption, see FINAL Masterscore row D). */
  overall: number;
  lowestDomain: { name: string; index: number } | null;
  levelFromScores: MasterLevel;
  levelFromKnockouts: MasterLevel;
  knockoutsAt0: string[];
  knockoutsAt50: string[];
}

/** Null until all three values are shown (no overall assessment from incomplete data). */
export function computeMasterScore(score: ScoreResult, answers: AnswerMap): MasterScore | null {
  if (score.crisis || score.dimensions.some((d) => d.displayIndex == null)) return null;
  const t = MASTER_THRESHOLDS;
  const overall = Math.round(score.dimensions.reduce((s, d) => s + (d.displayIndex ?? 0), 0) / score.dimensions.length);
  const domains = score.dimensions.flatMap((d) => d.domains).filter((m) => m.index != null);
  const lowest = domains.length ? domains.reduce((a, b) => ((b.index ?? 101) < (a.index ?? 101) ? b : a)) : null;
  const low = lowest?.index ?? 100;
  const levelFromScores: MasterLevel = overall >= t.S1 && low >= t.S2 ? 1 : overall >= t.S3 && low >= t.S4 ? 2 : 3;

  const at0: string[] = [];
  const at50: string[] = [];
  for (const q of score.applicable) {
    if (!q.knockout) continue;
    const c = score.controls[q.id];
    const p = c?.auto ? 100 : knockoutPoints(q, answers[q.id]);
    if (p === 0) at0.push(q.id);
    else if (p === 50) at50.push(q.id);
  }
  const levelFromKnockouts: MasterLevel = at0.length > 0 || at50.length >= t.K1 ? 3 : at50.length > 0 ? 2 : 1;
  const level = Math.max(levelFromScores, levelFromKnockouts) as MasterLevel;
  return {
    level, label: MASTER_LABEL[level], overall,
    lowestDomain: lowest ? { name: lowest.name, index: Math.round(lowest.index!) } : null,
    levelFromScores, levelFromKnockouts, knockoutsAt0: at0, knockoutsAt50: at50,
  };
}
