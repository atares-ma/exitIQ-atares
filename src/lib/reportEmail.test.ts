import { describe, expect, it } from 'vitest';
import { buildResult } from '../model/plan';
import { questionText } from '../model/routing';
import { blankContext } from './context';
import { deepList } from './journey';
import { teamEmailHtml, teamSubject, userEmailHtml, validateForm } from './reportEmail';
import type { AnswerMap, AssessmentContext } from '../model/types';

const ctx: AssessmentContext = {
  ...blankContext(), ownershipTags: ['private_family'], managementModel: 'employed', intents: ['whole'], liquidity: 'no_pressure',
  horizon: 'm6_18', topics: ['debt'], seller: 'individuals_domestic', company: { ...blankContext().company, largestCustomer: '20_30' },
};
const answers: AnswerMap = {};
for (const x of deepList(ctx, {})) answers[x.q.id] = { status: 'substantive', points: 50, answeredAt: '2026-12-02T09:00:00Z' };
answers.Q16 = { status: 'clarify', answeredAt: '2026-12-02T09:00:00Z' };

describe('report request emails', () => {
  it('validates the form', () => {
    expect('error' in validateForm({ name: '', email: 'a@b.de' })).toBe(true);
    expect('error' in validateForm({ name: 'Max', email: 'kein-mail' })).toBe(true);
    const ok = validateForm({ name: ' Max Muster ', email: 'max@firma.de', company: '', note: 'Hallo', techspheres: false });
    expect(ok).toEqual({ form: { name: 'Max Muster', email: 'max@firma.de', company: null, phone: null, note: 'Hallo', techspheres: false } });
  });
  it('builds the team mail with contact, values, plan and every answer, escaping user text', () => {
    const form = { name: '<script>x</script>', email: 'max@firma.de', company: 'Muster GmbH', phone: null, note: 'Bitte <b>schnell</b>', techspheres: false };
    const html = teamEmailHtml(form, ctx, answers, buildResult(ctx, answers), { assessmentId: 'abc', requestedAt: new Date('2026-12-02T10:00:00Z') });
    expect(teamSubject(form)).toBe('[ExitIQ] Ausführlicher Bericht angefordert – Muster GmbH');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Strategische Klarheit');
    expect(html).toContain('Adhoc Maßnahmen');
    expect(html).toContain('Detaillierter Maßnahmenplan');
    expect(html).not.toContain('Checkliste Exit-Vorbereitung:');
    expect(html).toContain('Nicht relevant oder nicht bekannt');
    expect(html).toContain('Automatisch beantwortet');
    for (const x of deepList(ctx, answers)) expect(html).toContain(questionText(x.q, ctx, answers).question.slice(0, 25).replace(/&/g, '&amp;').replace(/"/g, '&quot;'));
  });
  it('keeps the confirmation to a fixed text', () => {
    const html = userEmailHtml({ name: 'Max <img>', email: 'x@y.de', company: null, phone: null, note: 'Werbung http://spam', techspheres: false });
    expect(html).toContain('Max &lt;img&gt;');
    expect(html).not.toContain('spam');
  });
});
