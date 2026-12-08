// Acceptance checks for R2-13 to R2-27 (Änderungsliste Runde 2, 28.11./01.12.2026).

import { describe, expect, it } from 'vitest';
import { blankContext } from '../lib/context';
import { deepList } from '../lib/journey';
import { isInternal } from '../lib/remote';
import { cardData } from './cards';
import { QUESTION_BY_ID } from './catalogue';
import { withTerms } from './glossary';
import { TOPIC_OPTIONS } from './options';
import { buildResult } from './plan';
import { naLabel, questionText, shownQuestions, statusLabel, statusLine } from './routing';
import type { AnswerMap, AssessmentContext, Points } from './types';

const T = '2026-12-02T09:00:00.000Z';
const ctxOf = (p: Partial<AssessmentContext>): AssessmentContext => ({ ...blankContext(), ...p, company: { ...blankContext().company, ...p.company } });
const sub = (points: Points): AnswerMap[string] => ({ status: 'substantive', points, answeredAt: T });
const ids = (ctx: AssessmentContext) => shownQuestions(ctx, {}).map((q) => q.id);
const owner = ctxOf({ ownershipTags: ['private_family'], managementModel: 'owner_led', intents: ['whole'], liquidity: 'no_pressure', horizon: 'm6_18', topicsNone: true, seller: 'individuals_domestic' });

describe('R2-13 ?internal', () => {
  it('keeps the test mark after the address loses the parameter, and ?internal=off clears it', () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
    expect(isInternal('')).toBe(false);
    expect(isInternal('?internal')).toBe(true);
    expect(isInternal('')).toBe(true);
    expect(isInternal('?internal=off')).toBe(false);
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });
});

describe('R2-16 Wert erscheint nach rund …', () => {
  it('uses 80 % of the card questions, rounded up', () => {
    const ctx = ctxOf({ ...owner, managementModel: 'employed', topics: ['debt', 'acquisitions', 'employee_equity', 'regulated', 'contingent'], topicsNone: false, company: { largestCustomer: '20_30' } as AssessmentContext['company'] });
    const r = buildResult(ctx, {});
    const c = cardData(r.dimensions[2], r.score, ctx, {});
    expect(c.total).toBe(14); // Q31 removed (catalogue 3.0)
    expect(c.valueFrom).toBe(12);
  });
});

describe('R2-17 to R2-21 Spezialthemen', () => {
  const opt = (v: string) => TOPIC_OPTIONS.find((o) => o.value === v)!;
  it('uses the new wording', () => {
    expect(opt('regulated')).toMatchObject({ label: 'Behördliche Erlaubnis für Ihr Geschäft nötig', sub: 'z. B. Meisterpflicht, Konzession, Kassenzulassung oder BaFin-Lizenz, nicht die normale Gewerbeanmeldung' });
    expect(opt('contingent')).toMatchObject({ label: 'Earn-out oder Rückbeteiligung denkbar' });
    expect(opt('shared_services').label).toBe('Leistungen oder Immobilie des Eigentümers, die nicht mitverkauft werden');
    expect(opt('debt').sub).toBe('z. B. Bankkredit, Darlehen eines Gesellschafters, Grundschuld oder Ihre persönliche Bürgschaft');
    expect(opt('acquisitions').label).toBe('Zugekauftes Unternehmen, das noch integriert wird');
    expect(withTerms(opt('acquisitions').label).some((p) => typeof p !== 'string' && p.term === 'integriert')).toBe(true);
  });
  it('R2-19: owners get only Q46 and Q49 for the topic, in owner wording; Konzern keeps all six', () => {
    const withTopic = ctxOf({ ...owner, topics: ['shared_services'], topicsNone: false });
    const added = ids(withTopic).filter((id) => !ids(owner).includes(id));
    expect(added).toEqual(['Q46', 'Q49']);
    expect(questionText(QUESTION_BY_ID.Q46, withTopic).question).toBe('Ist geklärt, wie Leistungen, die Ihr Unternehmen heute von Ihnen privat oder von einer anderen Ihrer Firmen bezieht, nach dem Verkauf weiterlaufen?');
    expect(questionText(QUESTION_BY_ID.Q46, withTopic).anchors[2]).toBe('Ja, für jede dieser Leistungen gibt es eine Lösung.');
    expect(questionText(QUESTION_BY_ID.Q49, withTopic).question).toContain('Betriebsaufspaltung');
    const corp = ctxOf({ ...withTopic, ownershipTags: ['corporate_group'], managementModel: 'employed', seller: 'unknown' });
    expect(ids(corp).filter((id) => ['Q44', 'Q45', 'Q46', 'Q47', 'Q48', 'Q49'].includes(id))).toHaveLength(6);
    expect(questionText(QUESTION_BY_ID.Q46, corp).question).toContain('vom Konzern');
  });
});

describe('R2-22 Notiz zu unsicheren Themen', () => {
  it('adds the note to the task', () => {
    const ctx = ctxOf({ ...owner, topicsNone: false, uncertainTopics: ['debt'], uncertainNote: 'Bürgschaft unklar' });
    const t = buildResult(ctx, {}).tasks.find((x) => x.key === 'TOPIC:debt')!;
    expect(t.reason).toContain('Ihre Notiz: Bürgschaft unklar');
  });
});

describe('R2-23 to R2-27 Wortlaute', () => {
  it('one option "Nicht relevant oder nicht bekannt" everywhere (feedback round 2)', () => {
    expect(statusLine(QUESTION_BY_ID.Q07, owner)).toBe('clarify');
    expect(statusLabel(QUESTION_BY_ID.Q07, 'clarify')).toBe('Nicht relevant oder nicht bekannt');
    expect(statusLabel(QUESTION_BY_ID.Q06, 'clarify')).toBe('Nicht relevant oder nicht bekannt');
    expect(statusLabel(QUESTION_BY_ID.Q07, 'lookup')).toBe('Nicht relevant oder nicht bekannt');
    expect(statusLine(QUESTION_BY_ID.Q10, owner)).toBeNull();
    expect(naLabel(QUESTION_BY_ID.Q10)).toBe('Nicht relevant oder nicht bekannt');
    // Q28, Q48, Q53: no separate status option any more, only the merged one.
    for (const id of ['Q28', 'Q48', 'Q53']) {
      expect(statusLine(QUESTION_BY_ID[id], owner)).toBeNull();
      expect(naLabel(QUESTION_BY_ID[id])).toBe('Nicht relevant oder nicht bekannt');
    }
  });
  it('shows the new texts with their Erläuterung', () => {
    const q07 = questionText(QUESTION_BY_ID.Q07, owner);
    expect(q07.question).toBe('Wissen Sie, wie viel Ihr Unternehmen in einem normalen Jahr verdient, also ohne Sondereffekte?');
    expect(q07.hint).toMatch(/^Sondereffekte sind z\. B\./);
    const vc = ctxOf({ ...owner, ownershipTags: ['vc'] });
    expect(questionText(QUESTION_BY_ID.Q07, vc).hint).toBeUndefined();
    expect(questionText(QUESTION_BY_ID.Q10, owner).anchors[2]).toBe('Ja, mit Zahlen über mehrere Jahre.');
    expect(questionText(QUESTION_BY_ID.Q21, owner).question).toBe('Passen Ihre Monatszahlen der letzten drei Jahre zu Ihren Jahresabschlüssen?');
    const acq = ctxOf({ ...owner, topics: ['acquisitions'], topicsNone: false });
    expect(questionText(QUESTION_BY_ID.Q21, acq).question).toBe('Passen Ihre Monatszahlen der letzten drei Jahre zu Ihren Jahresabschlüssen, auch für die zugekauften Unternehmen?');
    expect(questionText(QUESTION_BY_ID.Q21, acq).hint).toContain('Monatsauswertungen (BWA)');
    expect(QUESTION_BY_ID.Q29.name).toBe('Steuerliche Risiken');
    expect(questionText(QUESTION_BY_ID.Q29, owner).anchors[0]).toBe('Nein, das haben wir nicht gezielt geprüft.');
  });
});

describe('Werte unverändert', () => {
  it('keeps points: all answers at 50 give 50 / 50 / 55 (Q26 automatic at 100)', () => {
    const answers: AnswerMap = {};
    for (const x of deepList(owner, {})) answers[x.q.id] = sub(50);
    expect(buildResult(owner, answers).dimensions.map((d) => d.displayIndex)).toEqual([50, 50, 55]);
  });
});
