// Content of the two emails sent when a user requests a detailed report:
// one to the atares team (everything needed to prepare the report) and a
// short confirmation to the user. Pure functions: the Edge Function
// report-request recomputes the result from the stored answers and calls
// these; tests call them directly.

import { HOLIDAY, HOLIDAY_NOTE, isHolidayPeriod } from './holiday';
import { answerLabel } from '../model/answers';
import { CHAPTERS, PROFILE_NAMES, QUESTION_BY_ID, ROUTE_LABELS } from '../model/catalogue';
import {
  COUNTRY_OPTIONS, EARNINGS_OPTIONS, HORIZON_OPTIONS, LARGEST_CUSTOMER_OPTIONS, LIQUIDITY_OPTIONS, MANAGEMENT_OPTIONS, OWNERSHIP_OPTIONS,
  RECURRING_OPTIONS, SELLER_TAX_OPTIONS, TOPIC_SHORT, labelOf,
} from '../model/options';
import type { Result } from '../model/plan';
import { statusLabel, activeTopics, asksSellerTax, intentLabel, naLabel, questionText, sellerLabel, uncertainTopics } from '../model/routing';
import type { AnswerMap, AssessmentContext } from '../model/types';
import { deepList } from './journey';

export interface ReportRequestForm {
  name: string;
  email: string;
  company: string | null;
  phone: string | null;
  note: string | null;
  /** Also register for TechSpheres (Florian, Dez. 2026, item 9). */
  techspheres: boolean;
}

export const LIMITS = { name: 120, email: 200, company: 200, phone: 60, note: 2000 };
export const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;

/** Trims and checks the form; returns the cleaned form or an error text (German, shown to the user). */
export function validateForm(raw: Partial<Record<keyof ReportRequestForm, unknown>>): { form: ReportRequestForm } | { error: string } {
  const s = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max + 1) : '');
  const name = s(raw.name, LIMITS.name);
  const email = s(raw.email, LIMITS.email);
  const company = s(raw.company, LIMITS.company);
  const phone = s(raw.phone, LIMITS.phone);
  const note = s(raw.note, LIMITS.note);
  if (!name) return { error: 'Bitte geben Sie Ihren Namen an.' };
  if (name.length > LIMITS.name) return { error: 'Der Name ist zu lang.' };
  if (!EMAIL_RE.test(email) || email.length > LIMITS.email) return { error: 'Bitte geben Sie eine gültige E-Mail-Adresse an.' };
  if (company.length > LIMITS.company || phone.length > LIMITS.phone || note.length > LIMITS.note) return { error: 'Eine Angabe ist zu lang.' };
  return { form: { name, email, company: company || null, phone: phone || null, note: note || null, techspheres: raw.techspheres === true } };
}

const esc = (x: unknown) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function answerText(id: string, ctx: AssessmentContext, answers: AnswerMap, auto: boolean): string {
  if (auto) return 'Automatisch beantwortet (100) aus den Angaben in der Einrichtung';
  const a = answers[id];
  const q = QUESTION_BY_ID[id];
  if (!a || a.inactiveSince) return 'Nicht beantwortet';
  if (a.requiresReconfirmation) return 'Wieder im Umfang, noch nicht bestätigt';
  if (a.status === 'not_applicable') return naLabel(q);
  if (a.status === 'clarify' || a.status === 'lookup') return statusLabel(q, a.status);
  const t = questionText(q, ctx, answers);
  const follow = a.followUp ? ` · Zusatzfrage: ${a.followUp === 'yes' ? 'Ja' : 'Nein'}` : '';
  return `${answerLabel(q, t.anchors, a)} (${a.points ?? 'offen'} Punkte)${follow}`;
}

/** Facts about the setting, as label/value rows. */
export function contextRows(ctx: AssessmentContext, r: Result): [string, string][] {
  const c = ctx.company;
  const company = [
    c.businessModel, c.sector, c.revenueBand ? `Umsatz ${c.revenueBand}` : null, c.employeeBand ? `${c.employeeBand} Mitarbeitende` : null,
    c.country ? labelOf(COUNTRY_OPTIONS, c.country) : null,
    c.largestCustomer ? `Größter Kunde ${labelOf(LARGEST_CUSTOMER_OPTIONS, c.largestCustomer)}` : null,
    c.recurringShare ? `Wiederkehrende Umsätze ${labelOf(RECURRING_OPTIONS, c.recurringShare)}` : null,
    c.earnings ? `Ergebnis: ${labelOf(EARNINGS_OPTIONS, c.earnings)}` : null,
  ].filter(Boolean).join(' · ');
  return [
    ['Eigentümer', ctx.ownershipTags.map((t) => labelOf(OWNERSHIP_OPTIONS, t)).join(', ')],
    ['Führung', labelOf(MANAGEMENT_OPTIONS, ctx.managementModel)],
    ['Vorhaben', ctx.intents.map((i) => intentLabel(ctx, i)).join(', ')],
    ['Zahlungen nächste 6 Monate', labelOf(LIQUIDITY_OPTIONS, ctx.liquidity)],
    ['Perspektive', PROFILE_NAMES[r.score.profile]],
    ['Ansprache', labelOf(HORIZON_OPTIONS, ctx.horizon)],
    ['Spezialthemen', [...activeTopics(ctx).map((t) => TOPIC_SHORT[t]), ...uncertainTopics(ctx).map((t) => `${TOPIC_SHORT[t]} (unsicher)`)].join(', ') || 'Nichts davon'],
    ['Verkäufer', ctx.seller ? `${sellerLabel(ctx, ctx.seller)}${asksSellerTax(ctx) && ctx.sellerTax ? `, ${labelOf(SELLER_TAX_OPTIONS, ctx.sellerTax)}` : ''}` : 'Nicht angegeben'],
    ['Module', r.activeModules.map((m) => ROUTE_LABELS[m]).join(', ') || 'Nur Kernfragen'],
    ['Unternehmensangaben', company || 'Keine Angaben'],
  ];
}

function valueText(d: Result['dimensions'][number]): string {
  if (d.displayIndex == null) return `noch kein Wert (${Math.round(d.coverage * 100)} % Abdeckung)`;
  if (d.status === 'complete') return `${d.displayIndex} von 100, vollständig`;
  return `${d.displayIndex} von 100, vorläufig (${Math.round(d.lower)} bis ${Math.round(d.upper)})`;
}

export function teamSubject(form: ReportRequestForm): string {
  return `[ExitIQ] Ausführlicher Bericht angefordert – ${form.company || form.name}`;
}

/** The email to the atares team: contact, setting, values, plan and all answers. */
export function teamEmailHtml(form: ReportRequestForm, ctx: AssessmentContext, answers: AnswerMap, r: Result, meta: { assessmentId: string; requestedAt: Date }): string {
  const row = (k: string, v: string) => `<tr><td style="padding:4px 12px 4px 0;color:#324e5e;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:4px 0">${esc(v)}</td></tr>`;
  const h = (t: string) => `<h2 style="font-size:16px;color:#002336;margin:24px 0 8px;border-bottom:1px solid #cbd2d6;padding-bottom:4px">${esc(t)}</h2>`;
  const list = deepList(ctx, answers);
  const autoIds = r.score.applicable.filter((q) => r.score.controls[q.id]?.auto).map((q) => q.id);
  const taskLi = (t: Result['tasks'][number]) => `<li style="margin-bottom:8px"><b>${esc(t.title)}</b> · ${esc(t.suggestedTiming)}${t.kind === 'critical' ? ' · <span style="color:#c4301c">kritisch</span>' : ''}${t.reason ? `<br><span style="color:#324e5e">${esc(t.reason)}</span>` : ''}${t.evidence ? `<br><span style="color:#324e5e">Nachweis: ${esc(t.evidence)}</span>` : ''}</li>`;

  const answersHtml = CHAPTERS.map((ch, i) => {
    const items = [...list.filter((x) => x.chapter === i).map((x) => x.q.id), ...autoIds.filter((id) => QUESTION_BY_ID[id].chapter === i)];
    if (!items.length) return '';
    return `<h3 style="font-size:14px;color:#003e5f;margin:16px 0 6px">Kapitel ${i + 1}: ${esc(ch.title)}</h3><table style="border-collapse:collapse;font-size:13px;width:100%">${items.map((id) => {
      const q = QUESTION_BY_ID[id];
      return `<tr><td style="padding:5px 10px 5px 0;vertical-align:top;width:45%;border-bottom:1px solid #f2f3f4">${esc(questionText(q, ctx, answers).question)}</td><td style="padding:5px 0;vertical-align:top;border-bottom:1px solid #f2f3f4">${esc(answerText(id, ctx, answers, autoIds.includes(id)))}</td></tr>`;
    }).join('')}</table>`;
  }).join('');

  return `<!DOCTYPE html><html lang="de"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:24px;background:#f4f6f8;font-family:Aptos,'Segoe UI',Arial,sans-serif;color:#002336">
<div style="max-width:760px;margin:0 auto;background:#fff;padding:28px;border-radius:12px">
<h1 style="font-size:20px;margin:0 0 4px">Ausführlicher Bericht angefordert</h1>
<p style="margin:0 0 16px;color:#324e5e;font-size:13px">${esc(meta.requestedAt.toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }))} · Assessment ${esc(meta.assessmentId)}</p>
<p style="margin:0 0 16px;font-size:14px;background:#e6f5f5;border-left:3px solid #00c3bf;padding:10px 12px;border-radius:0 8px 8px 0"><b>Ablauf:</b> ${isHolidayPeriod(meta.requestedAt) ? `Anfrage zwischen den Jahren: Dem Anfragenden wurde die Auslieferung in der Woche ab dem ${HOLIDAY.deliveryWeek} zugesagt.` : `Bericht bis spätestens ${esc(new Date(meta.requestedAt.getTime() + 48 * 3600 * 1000).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))} Uhr erstellen (48 Stunden).`} Vor dem Versand gibt ein Partner den Bericht nach der Qualitätskontrolle frei.</p>
${h('Kontakt')}<table style="font-size:14px">${row('Name', form.name)}${row('E-Mail', form.email)}${form.company ? row('Unternehmen', form.company) : ''}${form.phone ? row('Telefon', form.phone) : ''}${row('TechSpheres', form.techspheres ? 'Ja, möchte sich für TechSpheres registrieren' : 'Nein')}</table>
${form.note ? `<p style="font-size:14px;background:#f2f3f4;padding:10px 12px;border-radius:8px;white-space:pre-wrap">${esc(form.note)}</p>` : ''}
${h('Ausgangslage')}<table style="font-size:14px">${contextRows(ctx, r).map(([k, v]) => row(k, v)).join('')}</table>
${h('Gesamteinschätzung')}<p style="font-size:15px;margin:0"><b>${esc(r.master ? r.master.label : 'Noch keine Gesamteinschätzung (nicht alle drei Werte stehen fest)')}</b>${r.master ? ` · Gesamtwert ${r.master.overall}${r.master.lowestDomain ? ` · niedrigster Bereich: ${esc(r.master.lowestDomain.name)} (${r.master.lowestDomain.index})` : ''}` : ''}</p>
${r.master && (r.master.knockoutsAt0.length || r.master.knockoutsAt50.length) ? `<p style="font-size:13px;color:#324e5e;margin:6px 0 0">K.O.-Fragen bei 0: ${esc(r.master.knockoutsAt0.map((id) => QUESTION_BY_ID[id].name).join(', ') || 'keine')} · bei 50: ${esc(r.master.knockoutsAt50.map((id) => QUESTION_BY_ID[id].name).join(', ') || 'keine')}</p>` : ''}
${h('Werte')}<table style="font-size:14px">${r.dimensions.map((d) => row(d.name, valueText(d))).join('')}</table>
${r.risks.length ? `${h('Kritische Voraussetzungen und Hinweise')}<ul style="font-size:14px;padding-left:18px">${r.risks.map((k) => `<li><b>${esc(k.title)}.</b> ${esc(k.text)}</li>`).join('')}</ul>` : ''}
${h('Adhoc Maßnahmen')}<p style="font-size:13px;margin:0 0 6px;color:#324e5e">Die fünf wichtigsten Schritte, wie auf der Ergebnisseite.</p><ol style="font-size:14px;padding-left:20px">${r.topSteps.map(taskLi).join('')}</ol>
${h(`Detaillierter Maßnahmenplan: ${r.measures.count.short} kurzfristige, ${r.measures.count.long} langfristige Maßnahmen`)}${r.measures.chapters.map((ch) => `<h3 style="font-size:14px;color:#003e5f;margin:14px 0 4px">${esc(ch.title)}</h3>${ch.sections.map((sec) => `${sec.sub ? `<p style="font-size:13px;margin:6px 0 2px;color:#007775"><b>${esc(sec.sub)}</b></p>` : ''}${sec.asked ? '' : '<p style="font-size:12px;margin:0;color:#324e5e"><i>In ExitIQ nicht abgefragt, Standardmaßnahmen</i></p>'}<ul style="font-size:13px;padding-left:18px;margin:4px 0">${sec.measures.map((m) => `<li style="margin-bottom:4px">[${m.h === 'short' ? '3–12 Mon.' : '12–36 Mon.'}] ${esc(m.text)} <span style="color:#98a6ae">(${esc(m.id)}${m.sources.length ? `; ${esc(m.sources.join(', '))}` : ''})</span></li>`).join('')}</ul>`).join('')}`).join('')}
${r.checklist.length ? `${h('Unterlagen')}<ul style="font-size:14px;padding-left:18px">${r.checklist.map((c) => `<li>${esc(c.title)}</li>`).join('')}</ul>` : ''}
${h('Alle Antworten')}${answersHtml}
<p style="font-size:12px;color:#324e5e;margin-top:24px">Antworten an diese E-Mail gehen direkt an ${esc(form.email)}. Modell ${esc(r.versions.catalogue)}, ${esc(r.versions.scoring)}.</p>
</div></body></html>`;
}

export const USER_SUBJECT = 'Ihre Checkliste Exit-Vorbereitung – Ihr ExitIQ-Bericht folgt';

/** Confirmation to the user. Fixed text; only the escaped name is filled in. */
export function userEmailHtml(form: ReportRequestForm, now: Date = new Date()): string {
  return `<!DOCTYPE html><html lang="de"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:24px;background:#f4f6f8;font-family:Aptos,'Segoe UI',Arial,sans-serif;color:#002336">
<div style="max-width:600px;margin:0 auto;background:#fff;padding:28px;border-radius:12px;font-size:15px;line-height:1.6">
<p>Guten Tag ${esc(form.name)},</p>
<p>vielen Dank für Ihre Anfrage. Im Anhang finden Sie vorab unsere <b>Checkliste Exit-Vorbereitung</b>. Sie zeigt, was Käufer typischerweise prüfen und was Sie kurz- und langfristig angehen können.</p>
<p>Ihre individuelle Auswertung erstellt das atares-Team auf Basis Ihrer ExitIQ-Selbsteinschätzung. ${isHolidayPeriod(now) ? `<b>${HOLIDAY_NOTE}</b>` : 'Sie erhalten sie in der Regel innerhalb von zwei Werktagen.'}</p>
<p>Ihre Selbsteinschätzung und Ihr Maßnahmenplan bleiben in ExitIQ für Sie abrufbar. Bei Fragen erreichen Sie uns unter <a href="mailto:atares@exitregeln.de" style="color:#007775">atares@exitregeln.de</a>.</p>
<p>Mit freundlichen Grüßen<br>Ihr atares-Team</p>
<p style="font-size:12px;color:#324e5e;margin-top:24px">Sie erhalten diese E-Mail, weil diese Adresse in ExitIQ für einen ausführlichen Bericht angegeben wurde. Falls Sie das nicht waren, können Sie diese E-Mail ignorieren.</p>
</div></body></html>`;
}

export function userEmailText(form: ReportRequestForm, now: Date = new Date()): string {
  return `Guten Tag ${form.name},\n\nvielen Dank für Ihre Anfrage. Im Anhang finden Sie vorab unsere Checkliste Exit-Vorbereitung.\n\nIhre individuelle Auswertung erstellt das atares-Team auf Basis Ihrer ExitIQ-Selbsteinschätzung. ${isHolidayPeriod(now) ? HOLIDAY_NOTE : 'Sie erhalten sie in der Regel innerhalb von zwei Werktagen.'}\n\nBei Fragen erreichen Sie uns unter atares@exitregeln.de.\n\nMit freundlichen Grüßen\nIhr atares-Team`;
}
