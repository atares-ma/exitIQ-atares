// Action plan from the catalogue of measures (Checkliste Exit-Vorbereitung).
// Decision (Offene Punkte 1 and 2): the catalogue of measures leads in the
// report and in the app; chapters that ExitIQ did not ask appear with
// standard measures and a note. Deterministic: same answers, same measures.

import { QUESTION_BY_ID } from './catalogue';
import { MAPPINGS, MEASURES, type Horizon, type MappingDef, type MeasureDef } from './measures-data';
import { isOpenScope, isPart } from './routing';
import { isKnown, type ScoreResult } from './scoring';
import type { AnswerMap, AssessmentContext } from './types';

export type { Horizon, MeasureDef } from './measures-data';

export const HORIZON_LABEL: Record<Horizon, string> = {
  short: 'Kurzfristig (3 bis 12 Monate)',
  long: 'Langfristig (12 bis 36 Monate)',
};

/** Chapters of the checklist in their order. */
export const CHECKLIST_CHAPTERS: { title: string; codes: string[] }[] = [
  { title: 'I. Finanzen', codes: ['I.1', 'I.2', 'I.3', 'I.4', 'I.5'] },
  { title: 'II. Struktur', codes: ['II.1', 'II.2', 'II.3'] },
  { title: 'III. Recht', codes: ['III.1', 'III.2'] },
  { title: 'IV. Digitalisierung', codes: ['IV'] },
  { title: 'V. ESG', codes: ['V'] },
  { title: 'VI. Marketing', codes: ['VI'] },
  { title: 'VII. Transaktionsdurchführung', codes: ['VII'] },
  { title: 'Weitere Maßnahmen', codes: [''] },
];

export interface PlannedMeasure extends MeasureDef {
  /** Names of the questions (or the starting position) that triggered it. */
  sources: string[];
  /** True for a standard measure of a chapter ExitIQ did not ask. */
  standard: boolean;
}

export interface MeasureSection { code: string; title: string; sub: string; asked: boolean; measures: PlannedMeasure[] }
export interface MeasureChapter { title: string; asked: boolean; sections: MeasureSection[] }

export interface MeasurePlan {
  chapters: MeasureChapter[];
  count: { short: number; long: number; standard: number };
}

const BY_ID: Record<string, MeasureDef> = Object.fromEntries(MEASURES.map((m) => [m.id, m]));

function fires(map: MappingDef, ctx: AssessmentContext, answers: AnswerMap, inScope: Set<string>): boolean {
  if (map.q === 'A1') return map.cond === 'scope' && (isOpenScope(ctx) || isPart(ctx));
  if (!inScope.has(map.q)) return false;
  const a = answers[map.q];
  if (!isKnown(a)) return false;
  const t = map.t;
  if (t === '0+50') return a.points === 0 || a.points === 50;
  if (t === '0') return a.points === 0;
  if (t.startsWith('c:')) return !!a.choice && t.slice(2).split(',').includes(a.choice);
  // Esma, 09.12.2026: Q16 answer 1 ("Nein, das haben wir noch nicht geprüft") leaves every lever open,
  // so it triggers all Q16 measures (the workbook links them only to answers 2 to 5 and their follow-ups).
  if (map.q === 'Q16' && a.choices?.includes('1') && (t.startsWith('m:') || t.startsWith('f:'))) return true;
  if (t.startsWith('m:')) return !!a.choices?.includes(t.slice(2));
  if (t.startsWith('f:')) {
    const v = a.follows?.[t.slice(2) as 'kpi' | 'digital'];
    return v === 0 || v === 50;
  }
  return false;
}

/** Measures triggered by the answers, plus standard measures for chapters not asked. */
export function buildMeasurePlan(ctx: AssessmentContext, answers: AnswerMap, score: ScoreResult): MeasurePlan {
  const inScope = new Set(score.applicable.map((q) => q.id));
  const sources = new Map<string, Set<string>>();
  const askedCodes = new Set<string>();
  for (const map of MAPPINGS) {
    const m = BY_ID[map.m];
    if (!m) continue;
    // A chapter counts as asked when a question in scope (or the starting position) maps into it.
    if (map.q === 'A1' ? isOpenScope(ctx) || isPart(ctx) : inScope.has(map.q)) askedCodes.add(m.code);
    if (!fires(map, ctx, answers, inScope)) continue;
    const name = map.q === 'A1' ? 'Verkaufsumfang (Ausgangslage)' : QUESTION_BY_ID[map.q]?.name ?? map.q;
    if (!sources.has(m.id)) sources.set(m.id, new Set());
    sources.get(m.id)!.add(name);
  }
  const chapters: MeasureChapter[] = [];
  let short = 0; let long = 0; let standard = 0;
  for (const ch of CHECKLIST_CHAPTERS) {
    const sections: MeasureSection[] = [];
    for (const code of ch.codes) {
      const all = MEASURES.filter((m) => m.code === code);
      if (!all.length) continue;
      const asked = askedCodes.has(code);
      let picked: PlannedMeasure[];
      if (asked || code === '') {
        picked = all.filter((m) => sources.has(m.id)).map((m) => ({ ...m, sources: [...sources.get(m.id)!], standard: false }));
      } else {
        // Open point 10, approved by Jan Pörschmann: the short-term measures of a chapter not asked are its standard measures.
        picked = all.filter((m) => m.h === 'short').map((m) => ({ ...m, sources: [], standard: true }));
      }
      if (!picked.length && asked) continue;
      for (const p of picked) { if (p.standard) standard++; else if (p.h === 'short') short++; else long++; }
      sections.push({ code, title: ch.title, sub: all[0].sub, asked: asked || code === '', measures: picked });
    }
    if (sections.length) chapters.push({ title: ch.title, asked: sections.some((s) => s.asked), sections });
  }
  return { chapters, count: { short, long, standard } };
}
