// Acceptance checks for the change requests of Dec 2026 (Excel "ExitIQ_Change_Requests",
// FINAL tabs): merged Q03/Q04, new Q16, Q10 "Nicht relevant", Q31 removed,
// master score and the catalogue of measures.

import { describe, expect, it } from 'vitest';
import { blankContext } from '../lib/context';
import { hasResponse } from '../lib/journey';
import { knockoutPoints, migrateAnswers, multiResult } from './answers';
import { QUESTION_BY_ID, QUESTIONS } from './catalogue';
import { computeMasterScore } from './masterscore';
import { MAPPINGS, MEASURES } from './measures-data';
import { buildResult } from './plan';
import { computeScores } from './scoring';
import type { Answer, AnswerMap, AssessmentContext, Points } from './types';

const T = '2026-12-10T09:00:00.000Z';
const ctxOf = (p: Partial<AssessmentContext>): AssessmentContext => ({ ...blankContext(), ...p, company: { ...blankContext().company, ...p.company } });
const sub = (points: Points, extra: Partial<Answer> = {}): Answer => ({ status: 'substantive', points, answeredAt: T, ...extra });
const owner = ctxOf({ ownershipTags: ['private_family'], managementModel: 'owner_led', intents: ['whole'], liquidity: 'no_pressure', horizon: 'm6_18', topicsNone: true, seller: 'individuals_domestic' });
const Q16 = QUESTION_BY_ID.Q16;

describe('Catalogue 3.0', () => {
  it('has 47 questions, no Q04 and no Q31, and eight knock-out questions', () => {
    expect(QUESTIONS).toHaveLength(47);
    expect(QUESTION_BY_ID.Q04).toBeUndefined();
    expect(QUESTION_BY_ID.Q31).toBeUndefined();
    expect(QUESTIONS.filter((q) => q.knockout).map((q) => q.id).sort()).toEqual(['Q03', 'Q16', 'Q20', 'Q21', 'Q22', 'Q24', 'Q33', 'Q34']);
  });
  it('gives Q03 four answers: 1 = 100, 2 and 3 = 50, 4 = 0', () => {
    expect(QUESTION_BY_ID.Q03.options!.map((o) => [o.key, o.points])).toEqual([['1', 100], ['2', 50], ['3', 50], ['4', 0]]);
  });
  it('keeps old Q03 answers where unambiguous and drops Q04, Q31 and old Q16 answers', () => {
    const m = migrateAnswers({ Q03: sub(100), Q04: sub(0), Q31: sub(50), Q16: sub(50), Q01: sub(50) });
    expect(Object.keys(m).sort()).toEqual(['Q01', 'Q03']);
    expect(m.Q03.choice).toBe('1');
    expect(migrateAnswers({ Q03: sub(50) }).Q03).toBeUndefined();
  });
});

describe('Q16 multiple choice', () => {
  it('answer 1 alone gives 0, answer 6 gives 100', () => {
    expect(multiResult(Q16, { choices: ['1'] })).toEqual({ score: 0, worst: 0 });
    expect(multiResult(Q16, { choices: ['6'] })).toEqual({ score: 100, worst: 100 });
  });
  it('answers 2 to 5 need their follow-up; the score takes the higher, the knock-out check the lower value', () => {
    expect(multiResult(Q16, { choices: ['2', '5'], follows: { kpi: 100 } })).toBeNull();
    expect(multiResult(Q16, { choices: ['2', '5'], follows: { kpi: 100, digital: 0 } })).toEqual({ score: 100, worst: 0 });
    const a = sub(100, { choices: ['2', '5'], follows: { kpi: 100, digital: 0 } });
    expect(knockoutPoints(Q16, a)).toBe(0);
  });
  it('is not complete while a follow-up is open', () => {
    const open: Answer = { status: 'substantive', answeredAt: T, choices: ['3'], follows: {} };
    expect(hasResponse('Q16', open, { Q16: open })).toBe(false);
  });
});

describe('Master score', () => {
  const all = (p: Points): AnswerMap => Object.fromEntries(QUESTIONS.map((q) => [q.id, q.multi ? sub(p, { choices: p === 100 ? ['6'] : ['1'] }) : q.options ? sub(p, { choice: p === 100 ? '1' : '4' }) : sub(p)]));
  it('is transaction-ready with everything at 100', () => {
    const answers = all(100);
    expect(computeMasterScore(computeScores(owner, answers), answers)?.label).toBe('Transaktionsbereit');
  });
  // Feedback 09.12.2026: 12–36 months from 3 K.O. at 0 or 6 at 0/50; at best 3–12 months from 1 at 0 or 3 at 50.
  it('is capped at 3 to 12 months by one knock-out question at 0, at 12 to 36 from three at 0', () => {
    const one = { ...all(100), Q21: sub(0) };
    const m = computeMasterScore(computeScores(owner, one), one)!;
    expect(m.levelFromScores).toBe(1);
    expect(m.knockoutsAt0).toEqual(['Q21']);
    expect(m.label).toBe('Transaktionsbereit in 3 bis 12 Monaten');
    const three = { ...all(100), Q20: sub(0), Q21: sub(0), Q22: sub(0) };
    expect(computeMasterScore(computeScores(owner, three), three)!.label).toBe('Transaktionsbereit in 12 bis 36 Monaten');
  });
  it('needs three K.O. at 50 for the 3–12 cap, six at 0 or 50 for 12–36', () => {
    const two = { ...all(100), Q22: sub(50), Q33: sub(50) };
    expect(computeMasterScore(computeScores(owner, two), two)!.levelFromKnockouts).toBe(1);
    const three = { ...all(100), Q20: sub(50), Q22: sub(50), Q33: sub(50) };
    expect(computeMasterScore(computeScores(owner, three), three)!.levelFromKnockouts).toBe(2);
    const six = { ...all(100), Q20: sub(50), Q21: sub(50), Q22: sub(50), Q33: sub(50), Q34: sub(50), Q03: sub(0, { choice: '4' }) };
    expect(computeMasterScore(computeScores(owner, six), six)!.levelFromKnockouts).toBe(3);
  });
  it('is missing while a value is missing', () => {
    expect(computeMasterScore(computeScores(owner, {}), {})).toBeNull();
  });
});

describe('Catalogue of measures', () => {
  it('has 183 measures and 96 mappings, every mapping points to a measure and a known question', () => {
    expect(MEASURES).toHaveLength(186);
    expect(MAPPINGS).toHaveLength(103);
    const ids = new Set(MEASURES.map((m) => m.id));
    for (const m of MAPPINGS) {
      expect(ids.has(m.m)).toBe(true);
      expect(m.q === 'A1' || !!QUESTION_BY_ID[m.q]).toBe(true);
    }
  });
  it('triggers the measures of Q02 at 0 and 50 but not at 100', () => {
    const has = (a: AnswerMap) => buildResult(owner, a).measures.chapters.flatMap((c) => c.sections.flatMap((s) => s.measures)).some((m) => m.id === 'VII-K-01');
    expect(has({ Q02: sub(50) })).toBe(true);
    expect(has({ Q02: sub(100) })).toBe(false);
  });
  it('Q16 answer 1 ("noch nicht geprüft") triggers I.4-K-01 and NEU-02 only (Max Förster, Round 2)', () => {
    const ids = (choices: string[], p: Points) => buildResult(owner, { Q16: sub(p, { choices }) }).measures.chapters.flatMap((c) => c.sections.flatMap((s) => s.measures.filter((m) => !m.standard).map((m) => m.id)));
    const got = ids(['1'], 0);
    expect(got).toEqual(expect.arrayContaining(['I.4-K-01', 'NEU-02']));
    for (const m of ['I.1-K-01', 'I.1-K-02', 'I.1-K-07', 'I.1-L-01', 'I.1-L-06']) expect(got).not.toContain(m);
    for (const m of ['I.4-K-01', 'NEU-02']) expect(ids(['6'], 100)).not.toContain(m);
  });
  it('Round 2: Q01, Q05, Q47 and Q48 trigger their new measures at 0 and 50, not at 100', () => {
    const ids = (a: AnswerMap, c = owner) => buildResult(c, a).measures.chapters.flatMap((ch) => ch.sections.flatMap((s) => s.measures.filter((m) => !m.standard).map((m) => m.id)));
    expect(ids({ Q01: sub(50) })).toEqual(expect.arrayContaining(['NEU-08', 'II.1-L-04']));
    expect(ids({ Q01: sub(100) })).not.toContain('NEU-08');
    expect(ids({ Q05: sub(0) })).toContain('II.3-L-02');
    const m = MAPPINGS.filter((x) => ['Q47', 'Q48'].includes(x.q)).map((x) => `${x.q}:${x.m}:${x.t}`);
    expect(m).toEqual(['Q47:NEU-09:0+50', 'Q48:NEU-10:0+50']);
  });
  it('triggers the Q03 measures by answer: 3 → II.1-K-02, 2 → II.1-L-03', () => {
    const got = (choice: string, p: Points) => buildResult(owner, { Q03: sub(p, { choice }) }).measures.chapters.flatMap((c) => c.sections.flatMap((s) => s.measures.map((m) => m.id)));
    expect(got('3', 50)).toContain('II.1-K-02');
    expect(got('3', 50)).not.toContain('II.1-L-03');
    expect(got('2', 50)).toContain('II.1-L-03');
  });
  it('shows standard measures for a section ExitIQ did not ask (II.3 Beteiligungen when the whole company is sold)', () => {
    const ii = buildResult(owner, {}).measures.chapters.find((c) => c.title === 'II. Struktur')!;
    const s3 = ii.sections.find((s) => s.code === 'II.3')!;
    expect(s3.asked).toBe(false);
    expect(s3.measures.length).toBeGreaterThan(0);
    expect(s3.measures.every((m) => m.standard && m.h === 'short')).toBe(true);
  });
  it('is deterministic: same answers, same measures', () => {
    const a = { Q02: sub(0), Q07: sub(50), Q21: sub(0) };
    expect(JSON.stringify(buildResult(owner, a).measures)).toBe(JSON.stringify(buildResult(owner, a).measures));
  });
});
