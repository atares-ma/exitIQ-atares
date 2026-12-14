// Edge Function daily-analytics (Esma, 11.12.2026): the daily ExitIQ usage email.
// Called every morning by pg_cron (job "exitiq-daily-analytics") with the token from
// private.report_settings; recipients are kept there too. Body (optional):
//   { "from": ISO, "to": ISO, "label": "…" }  – any other period, e.g. a catch-up report.
// Default period: yesterday, 00:00–24:00 Berlin time. Internal visits (?internal) are excluded.
// Figures come from public.analytics_report(); visitors and referrers are in Vercel Analytics.

import { mailConfigured, sendMail } from '../_shared/mail';

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const env = (k: string, d = '') => Deno.env.get(k) ?? d;
const LAUNCH = '2026-12-09T23:00:00Z'; // 10.12.2026 00:00 Berlin
const NAVY = '#002336', TEAL = '#00c3bf', TEAL_DARK = '#007775', LIME = '#befc00', GREY = '#5b6f7a', LINE = '#dfe6ea', BG = '#f4f6f8';

interface Report {
  page_views: number; page_views_device: Record<string, number>; page_views_channel: Record<string, number>;
  starts: number; setup2: number; questions: number; interim: number; chapters: number[]; results: number;
  report_requests: number; talk_clicks: number; exports: number; stops: Record<string, number>;
  devices: Record<string, number>; median_minutes_result: number | null; internal_events: number;
  requests: { at: string; company: string | null; name: string }[];
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${fn}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return await res.json() as T;
}

/** UTC instant of 00:00 Berlin time on the given Berlin calendar day (YYYY-MM-DD). */
function berlinMidnight(day: string): Date {
  const guess = new Date(`${day}T00:00:00Z`);
  const off = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', timeZoneName: 'shortOffset' }).formatToParts(guess).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+1';
  const m = off.match(/GMT([+-])(\d+)(?::(\d+))?/);
  const mins = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 60;
  return new Date(guess.getTime() - mins * 60000);
}
const berlinDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
const fmt = (d: Date, withTime = true) => d.toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)} %` : '–');

function tile(label: string, value: number | string, sub: string, highlight = false): string {
  return `<td width="25%" style="padding:6px"><div style="background:${highlight ? NAVY : '#ffffff'};border:1px solid ${highlight ? NAVY : LINE};border-radius:12px;padding:16px 14px">
<div style="font-size:12px;color:${highlight ? '#bfe9e7' : GREY}">${esc(label)}</div>
<div style="font-size:30px;line-height:1.2;font-weight:300;color:${highlight ? LIME : NAVY};margin:4px 0">${esc(value)}</div>
<div style="font-size:12px;color:${highlight ? '#ffffff' : GREY}">${sub}</div></div></td>`;
}

function bar(label: string, n: number, base: number, note = ''): string {
  const w = base > 0 ? Math.max(2, Math.round((n / base) * 100)) : 0;
  return `<tr><td style="padding:6px 8px 6px 0;font-size:13px;color:${NAVY};white-space:nowrap">${esc(label)}</td>
<td style="padding:6px 0;width:100%"><div style="background:${BG};border-radius:6px;height:18px"><div style="background:${TEAL};width:${w}%;height:18px;border-radius:6px"></div></div></td>
<td style="padding:6px 0 6px 10px;font-size:13px;color:${NAVY};text-align:right;white-space:nowrap"><b>${n}</b> <span style="color:${GREY}">${base > 0 ? pct(n, base) : ''}${note}</span></td></tr>`;
}

function kv(obj: Record<string, number>, empty: string): string {
  const rows = Object.entries(obj).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return `<p style="margin:0;font-size:13px;color:${GREY}">${esc(empty)}</p>`;
  return `<table cellpadding="0" cellspacing="0" width="100%">${rows.map(([k, v]) => `<tr><td style="padding:4px 0;font-size:13px;color:${NAVY};border-bottom:1px solid ${LINE}">${esc(k)}</td><td style="padding:4px 0;font-size:13px;text-align:right;border-bottom:1px solid ${LINE}"><b>${v}</b></td></tr>`).join('')}</table>`;
}

const section = (title: string, body: string) => `<tr><td style="padding:22px 28px 0"><h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:${NAVY}">${esc(title)}</h2>${body}</td></tr>`;

const STOP_ORDER = ['Schritt 1: Kontext', 'Schritt 2: Einrichtung', 'In Kapitel 1', ...[1, 2, 3, 4, 5, 6, 7].map((k) => `Nach Kapitel ${k} von 8`)];
const STOP_EN: Record<string, string> = { 'Schritt 1: Kontext': 'Step 1: Context', 'Schritt 2: Einrichtung': 'Step 2: Setup', 'In Kapitel 1': 'During chapter 1' };
const stopLabel = (s: string) => STOP_EN[s] ?? s.replace(/^Nach Kapitel (\d) von 8$/, 'After chapter $1 of 8');

export interface DayRow { day: Date; r: Report }

function weekTable(days: DayRow[]): string {
  const sum = (f: (r: Report) => number) => days.reduce((a, d) => a + f(d.r), 0);
  const th = (t: string, left = false) => `<th style="padding:6px 8px;font-size:12px;font-weight:600;color:${GREY};text-align:${left ? 'left' : 'right'};border-bottom:2px solid ${NAVY}">${t}</th>`;
  const td = (v: string | number, left = false, bold = false) => `<td style="padding:6px 8px;font-size:13px;color:${NAVY};text-align:${left ? 'left' : 'right'};border-bottom:1px solid ${LINE}${bold ? ';font-weight:700' : ''}">${v}</td>`;
  const rows = days.map((d) => `<tr>${td(esc(d.day.toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', day: '2-digit', month: '2-digit' })), true)}${td(d.r.page_views)}${td(d.r.starts)}${td(d.r.results)}${td(d.r.report_requests)}</tr>`).join('');
  const total = `<tr style="background:${BG}">${td('Total', true, true)}${td(sum((r) => r.page_views), false, true)}${td(sum((r) => r.starts), false, true)}${td(sum((r) => r.results), false, true)}${td(sum((r) => r.report_requests), false, true)}</tr>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>${th('Day', true)}${th('Visits')}${th('Starts')}${th('Completed')}${th('Requests')}</tr>${rows}${total}</table>
<p style="margin:8px 0 0;font-size:12px;color:${GREY}">Each daily email covers one day (00:00–24:00 Berlin time). Visits = external visits to the start page, counted since 11.12.2026, 13:20. Vercel Analytics counts every page and also team tests, so its figures are higher.</p>`;
}

export function renderEmail(r: Report, total: Report, from: Date, to: Date, label: string, week: DayRow[] = []): string {
  const stops = STOP_ORDER.filter((s) => r.stops[s]).map((s) => bar(stopLabel(s), r.stops[s], r.starts)).join('');
  const insights: string[] = [];
  if (r.page_views > 0) insights.push(`${pct(r.starts, r.page_views)} of start-page visits began the questionnaire.`);
  if (r.starts > 0) insights.push(`${pct(r.results, r.starts)} of starts reached the result page.`);
  const late = (r.stops['Nach Kapitel 5 von 8'] ?? 0) + (r.stops['Nach Kapitel 6 von 8'] ?? 0) + (r.stops['Nach Kapitel 7 von 8'] ?? 0);
  if (late > 0) insights.push(`${late} ${late === 1 ? 'person' : 'people'} stopped late (after chapter 5–7), close to the result.`);
  if (r.starts === 0) insights.push('No questionnaire was started in this period.');
  const reqs = r.requests.length
    ? `<table cellpadding="0" cellspacing="0" width="100%">${r.requests.map((q) => `<tr><td style="padding:5px 0;font-size:13px;color:${NAVY};border-bottom:1px solid ${LINE}"><b>${esc(q.company || '–')}</b> · ${esc(q.name)}</td><td style="padding:5px 0;font-size:13px;color:${GREY};text-align:right;border-bottom:1px solid ${LINE}">${esc(fmt(new Date(q.at)))}</td></tr>`).join('')}</table>`
    : `<p style="margin:0;font-size:13px;color:${GREY}">No report requests in this period.</p>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:${BG};font-family:Aptos,'Segoe UI',Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:${NAVY};padding:24px 28px">
<div style="font-size:13px;color:${TEAL}">atares · ExitIQ · exitregeln.de</div>
<div style="font-size:24px;font-weight:300;color:#ffffff;margin-top:4px">${esc(label)}</div>
<div style="font-size:13px;color:#bfe9e7;margin-top:4px">${esc(fmt(from))} – ${esc(fmt(to))} (Berlin time)</div></td></tr>
<tr><td style="padding:18px 22px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
${tile('Start-page visits', r.page_views, `since launch: ${total.page_views}`)}
${tile('Questionnaire starts', r.starts, r.page_views ? `${pct(r.starts, r.page_views)} of visits` : `since launch: ${total.starts}`)}
${tile('Completed', r.results, `${pct(r.results, r.starts)} of starts`)}
${tile('Report requests', r.report_requests, `since launch: ${total.report_requests}`, true)}
</tr></table></td></tr>
${week.length ? section('Last 7 days', weekTable(week)) : ''}
${section('At a glance', `<ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.6;color:${NAVY}">${insights.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`)}
${section('Funnel', `<table role="presentation" cellpadding="0" cellspacing="0" width="100%">
${bar('Questionnaire started', r.starts, r.starts)}
${bar('Step 2 Setup reached', r.setup2, r.starts)}
${bar('Questions started', r.questions, r.starts)}
${bar('Interim result (ch. 4)', r.interim, r.starts)}
${r.chapters.map((n, i) => (i >= 4 ? bar(`Chapter ${i + 1} completed`, n, r.starts) : '')).join('')}
${bar('Result page reached', r.results, r.starts)}
${bar('Report requested', r.report_requests, r.starts)}
</table><p style="margin:8px 0 0;font-size:12px;color:${GREY}">Percentages refer to questionnaire starts.${r.median_minutes_result != null ? ` Median time to result: ${r.median_minutes_result} min.` : ''}</p>`)}
${section('Where people stopped', stops ? `<table role="presentation" cellpadding="0" cellspacing="0" width="100%">${stops}</table>` : `<p style="margin:0;font-size:13px;color:${GREY}">Nobody stopped early in this period.</p>`)}
${section('Devices and sources', `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="50%" valign="top" style="padding-right:12px"><div style="font-size:12px;color:${GREY};margin-bottom:4px">Starts by device</div>${kv(r.devices, 'No starts.')}</td>
<td width="50%" valign="top" style="padding-left:12px"><div style="font-size:12px;color:${GREY};margin-bottom:4px">Visits by source (utm_source)</div>${kv(r.page_views_channel, 'No visits counted yet.')}</td></tr></table>`)}
${section('Other actions', `<table cellpadding="0" cellspacing="0" width="100%">
<tr><td style="padding:4px 0;font-size:13px;color:${NAVY};border-bottom:1px solid ${LINE}">„Gespräch vereinbaren“ clicked</td><td style="text-align:right;font-size:13px;border-bottom:1px solid ${LINE}"><b>${r.talk_clicks}</b></td></tr>
<tr><td style="padding:4px 0;font-size:13px;color:${NAVY};border-bottom:1px solid ${LINE}">Excel plan downloaded</td><td style="text-align:right;font-size:13px;border-bottom:1px solid ${LINE}"><b>${r.exports}</b></td></tr></table>`)}
${section('Report requests', reqs)}
<tr><td style="padding:22px 28px 26px"><div style="border-left:3px solid ${LIME};background:${BG};padding:10px 14px;border-radius:0 8px 8px 0;font-size:12px;line-height:1.6;color:${GREY}">
Internal visits (opened via exitregeln.de/?internal) are excluded: ${r.internal_events} internal events in this period.
Unique visitors, referrers and countries: <a href="https://vercel.com/dashboard" style="color:${TEAL_DARK}">Vercel Analytics</a> (project exitregeln.de).
Anonymous figures, no cookies. Sent automatically every morning.</div></td></tr>
</table></td></tr></table></body></html>`;
}

Deno.serve(async (req: Request) => {
  try {
    const token = req.headers.get('x-report-token') ?? '';
    if (!token || !(await rpc<boolean>('daily_report_token_ok', { p_token: token }))) return new Response('forbidden', { status: 403 });
    if (!mailConfigured()) return new Response('mail not configured', { status: 503 });
    const body = (await req.json().catch(() => ({}))) as { from?: string; to?: string; label?: string; preview?: boolean };
    const now = new Date();
    const today = berlinMidnight(berlinDay(now));
    const from = body.from ? new Date(body.from) : new Date(berlinMidnight(berlinDay(new Date(today.getTime() - 12 * 3600 * 1000))));
    const to = body.to ? new Date(body.to) : today;
    const label = body.label ?? `Daily report ${fmt(from, false)}`;
    const [r, total] = await Promise.all([
      rpc<Report>('analytics_report', { p_from: from.toISOString(), p_to: to.toISOString() }),
      rpc<Report>('analytics_report', { p_from: LAUNCH, p_to: to.toISOString() }),
    ]);
    // Last 7 days up to the end of the period (one row per Berlin calendar day, newest last).
    const week: DayRow[] = [];
    for (let k = 6; k >= 0; k--) {
      const dayStart = berlinMidnight(berlinDay(new Date(to.getTime() - (k * 24 + 12) * 3600 * 1000)));
      if (dayStart.getTime() < new Date(LAUNCH).getTime()) continue;
      const dayEnd = berlinMidnight(berlinDay(new Date(dayStart.getTime() + 36 * 3600 * 1000)));
      week.push({ day: dayStart, r: await rpc<Report>('analytics_report', { p_from: dayStart.toISOString(), p_to: (dayEnd < to ? dayEnd : to).toISOString() }) });
    }
    const all = await rpc<string[]>('daily_report_recipients', {});
    // "preview": true sends only to the first recipient (for checking a change).
    const recipients = (body as { preview?: boolean }).preview ? all.slice(0, 1) : all;
    const from_ = env('REPORT_FROM', env('SMTP_USER') ? `atares ExitIQ <${env('SMTP_USER')}>` : 'ExitIQ <onboarding@resend.dev>');
    const out = await sendMail({
      from: from_, to: recipients, subject: `ExitIQ ${label}: ${r.page_views} visits · ${r.starts} starts · ${r.results} completed · ${r.report_requests} requests`,
      html: renderEmail(r, total, from, to, label, week),
      text: `ExitIQ ${label}\nVisits: ${r.page_views}\nStarts: ${r.starts}\nCompleted: ${r.results}\nReport requests: ${r.report_requests}`,
    });
    if (out.error) { console.error('daily-analytics:send', out.error); return new Response(JSON.stringify({ ok: false, error: out.error }), { status: 502 }); }
    return new Response(JSON.stringify({ ok: true, to: recipients.length, starts: r.starts, visits: r.page_views }), { headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error('daily-analytics:error', String(e));
    return new Response('error', { status: 500 });
  }
});
