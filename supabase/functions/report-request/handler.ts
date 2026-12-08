// Edge Function report-request: a user asks for a detailed report on the
// result page. Source file; `npm run build:report-function` bundles it with
// the scoring model into index.ts, which is what gets deployed.
//
// Security: the caller must be signed in (anonymous session) and own the
// assessment. The result is recomputed here from the stored answers, never
// taken from the request. At most 3 requests per assessment and per user
// within 24 hours. The confirmation mail has a fixed text (only the escaped
// name is filled in), so it cannot be used to send arbitrary content.
//
// Secrets / variables (Dashboard → Edge Functions → Secrets):
//   RESEND_API_KEY  required
//   REPORT_TO       default exitiq@atares.team (comma-separated list allowed)
//   REPORT_FROM     default "ExitIQ <onboarding@resend.dev>" (Resend's test sender, no own domain
//                   needed; it can only deliver to the email address of the Resend account, so
//                   that account must be registered with exitiq@atares.team, and the
//                   confirmation to the user is skipped). With a verified domain later, set
//                   e.g. "atares ExitIQ <exitiq@atares.team>" here and the confirmation is sent.
//   CHECKLIST_PDF_URL default https://exitiq-atares.vercel.app/media/Checkliste_Exit-Vorbereitung.pdf (attached to the confirmation)
//   AFFINITY_API_KEY optional: with it, every request is also entered in Affinity
//                   (person, organisation, note with the results; Florian Dez. 2026, item 8)
//   AFFINITY_LIST_ID optional: Affinity list the person is added to (e.g. the ExitIQ lead list)
//   ALLOWED_ORIGINS default https://exitiq-atares.vercel.app,https://exitregeln.de,https://www.exitregeln.de,https://exitiq.atares.team,http://localhost:5173,http://localhost:4173
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

import { blankContext } from '../../../src/lib/context';
import { teamEmailHtml, teamSubject, userEmailHtml, userEmailText, USER_SUBJECT, validateForm, type ReportRequestForm } from '../../../src/lib/reportEmail';
import { migrateAnswers } from '../../../src/model/answers';
import { buildResult } from '../../../src/model/plan';
import type { AnswerMap, AssessmentContext } from '../../../src/model/types';

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const env = (k: string, d = '') => Deno.env.get(k) ?? d;
const MAX_PER_DAY = 3;
const MAX_XLSX_B64 = 3_000_000;

function cors(req: Request): Record<string, string> {
  const allowed = env('ALLOWED_ORIGINS', 'https://exitiq-atares.vercel.app,https://exitregeln.de,https://www.exitregeln.de,https://exitiq.atares.team,http://localhost:5173,http://localhost:4173').split(',').map((s) => s.trim());
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

/** The checklist PDF (CHECKLIST_PDF_URL, default: the file in the app). Null when it cannot be fetched. */
async function checklistAttachment(): Promise<{ filename: string; content: string } | null> {
  try {
    const res = await fetch(env('CHECKLIST_PDF_URL', 'https://exitiq-atares.vercel.app/media/Checkliste_Exit-Vorbereitung.pdf'));
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('pdf')) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { filename: 'atares_Checkliste_Exit-Vorbereitung.pdf', content: btoa(bin) };
  } catch {
    return null;
  }
}

// ── Affinity (API v1, Basic auth with the key as password) ───────────────────
async function aff(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`https://api.affinity.co${path}`, {
    ...init,
    headers: { Authorization: `Basic ${btoa(`:${env('AFFINITY_API_KEY')}`)}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
}

async function toAffinity(form: ReportRequestForm, result: ReturnType<typeof buildResult>): Promise<{ personId: number | null; error: string | null }> {
  // Person: reuse by e-mail, otherwise create.
  const found = await (await aff(`/persons?term=${encodeURIComponent(form.email)}`)).json().catch(() => null) as { persons?: { id: number; emails?: string[] }[] } | null;
  let personId = found?.persons?.find((p) => (p.emails ?? []).map((e) => e.toLowerCase()).includes(form.email.toLowerCase()))?.id ?? null;
  let orgId: number | null = null;
  if (form.company) {
    const orgs = await (await aff(`/organizations?term=${encodeURIComponent(form.company)}`)).json().catch(() => null) as { organizations?: { id: number; name: string }[] } | null;
    orgId = orgs?.organizations?.find((o) => o.name.toLowerCase() === String(form.company).toLowerCase())?.id ?? null;
    if (!orgId) {
      const r = await aff('/organizations', { method: 'POST', body: JSON.stringify({ name: form.company }) });
      orgId = r.ok ? ((await r.json()) as { id: number }).id : null;
    }
  }
  if (!personId) {
    const parts = String(form.name).trim().split(/\s+/);
    const last = parts.length > 1 ? parts.pop()! : parts[0];
    const r = await aff('/persons', { method: 'POST', body: JSON.stringify({ first_name: parts.join(' ') || last, last_name: last, emails: [form.email], ...(orgId ? { organization_ids: [orgId] } : {}) }) });
    if (!r.ok) return { personId: null, error: `person ${r.status}` };
    personId = ((await r.json()) as { id: number }).id;
  }
  const listId = env('AFFINITY_LIST_ID');
  if (listId) await aff(`/lists/${encodeURIComponent(listId)}/list-entries`, { method: 'POST', body: JSON.stringify({ entity_id: personId }) });
  const values = result.dimensions.map((d) => `${d.name}: ${d.displayIndex ?? 'noch kein Wert'}`).join(' · ');
  const content = [
    'ExitIQ: ausführlicher Bericht angefordert',
    result.master ? `Gesamteinschätzung: ${result.master.label} (Gesamtwert ${result.master.overall})` : 'Gesamteinschätzung: noch offen',
    `Werte: ${values}`,
    `Maßnahmen: ${result.measures.count.short} kurzfristig, ${result.measures.count.long} langfristig`,
    form.phone ? `Telefon: ${form.phone}` : '',
    form.techspheres ? 'Möchte sich für TechSpheres registrieren.' : '',
    form.note ? `Nachricht: ${form.note}` : '',
  ].filter(Boolean).join('\n');
  await aff('/notes', { method: 'POST', body: JSON.stringify({ person_ids: [personId], ...(orgId ? { organization_ids: [orgId] } : {}), content }) });
  return { personId, error: null };
}

function json(req: Request, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });
}

async function rest(path: string, init: RequestInit = {}): Promise<Response> {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
}

async function sendMail(payload: Record<string, unknown>): Promise<{ id: string | null; error: string | null }> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({})) as { id?: string; message?: string; name?: string };
  return res.ok ? { id: body.id ?? null, error: null } : { id: null, error: (body.message || body.name || `HTTP ${res.status}`).slice(0, 500) };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'method_not_allowed' });
  const requestId = crypto.randomUUID();
  try {
    if (!env('RESEND_API_KEY')) return json(req, 503, { error: 'not_configured', message: 'Der E-Mail-Versand ist noch nicht eingerichtet.' });

    // Who is calling?
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const userRes = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: `Bearer ${token}` } });
    if (!userRes.ok) return json(req, 401, { error: 'unauthorized' });
    const user = await userRes.json() as { id?: string };
    if (!user.id) return json(req, 401, { error: 'unauthorized' });

    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) return json(req, 400, { error: 'bad_request' });
    const assessmentId = typeof body.assessmentId === 'string' && /^[0-9a-f-]{36}$/i.test(body.assessmentId) ? body.assessmentId : null;
    if (!assessmentId) return json(req, 400, { error: 'bad_request' });
    if (body.consent !== true) return json(req, 400, { error: 'consent_required', message: 'Bitte bestätigen Sie die Einwilligung.' });
    const v = validateForm(body as Record<string, unknown>);
    if ('error' in v) return json(req, 400, { error: 'invalid', message: v.error });
    const form = v.form;
    const xlsx = typeof body.xlsxBase64 === 'string' && body.xlsxBase64.length <= MAX_XLSX_B64 && /^[A-Za-z0-9+/=]+$/.test(body.xlsxBase64) ? body.xlsxBase64 : null;

    // Ownership
    const aRes = await rest(`assessments?id=eq.${assessmentId}&select=id,owner_id,context`);
    const rows = await aRes.json() as { id: string; owner_id: string; context: AssessmentContext }[];
    const assessment = Array.isArray(rows) ? rows[0] : undefined;
    if (!assessment || assessment.owner_id !== user.id) return json(req, 403, { error: 'forbidden' });

    // Rate limit (per assessment and per user, 24 hours)
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const rl = await rest(`report_requests?select=id&created_at=gte.${encodeURIComponent(since)}&or=(assessment_id.eq.${assessmentId},owner_id.eq.${user.id})`);
    const recent = await rl.json() as unknown[];
    if (Array.isArray(recent) && recent.length >= MAX_PER_DAY) {
      return json(req, 429, { error: 'rate_limited', message: 'Sie haben heute bereits mehrere Berichte angefordert. Bitte versuchen Sie es morgen erneut oder schreiben Sie an exitiq@atares.team.' });
    }

    // Recompute the result from the stored answers.
    const ansRes = await rest(`current_answers?assessment_id=eq.${assessmentId}&select=question_id,status,points,value,requires_reconfirmation,inactive_since,created_at`);
    const answerRows = await ansRes.json() as { question_id: string; status: string; points: number | null; value: { followUp?: 'yes' | 'no'; choice?: string; choices?: string[]; follows?: Record<string, 0 | 50 | 100> } | null; requires_reconfirmation: boolean; inactive_since: string | null; created_at: string }[];
    const answers: AnswerMap = {};
    for (const a of Array.isArray(answerRows) ? answerRows : []) {
      if (a.status === 'cleared') continue;
      answers[a.question_id] = {
        status: a.status as AnswerMap[string]['status'], points: (a.points ?? undefined) as 0 | 50 | 100 | undefined, answeredAt: a.created_at,
        followUp: a.value?.followUp ?? null, choice: a.value?.choice ?? null, choices: a.value?.choices ?? null, follows: a.value?.follows ?? null, requiresReconfirmation: a.requires_reconfirmation, inactiveSince: a.inactive_since,
      };
    }
    const base = blankContext();
    const ctx: AssessmentContext = { ...base, ...(assessment.context ?? {}), company: { ...base.company, ...(assessment.context?.company ?? {}) } };
    const result = buildResult(ctx, migrateAnswers(answers));
    if (result.crisis) return json(req, 400, { error: 'crisis', message: 'Für diesen Fall erstellt ExitIQ keinen Bericht.' });

    // Record the request before sending.
    const now = new Date();
    const ins = await rest('report_requests', {
      method: 'POST', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ assessment_id: assessmentId, owner_id: user.id, full_name: form.name, email: form.email, company: form.company, phone: form.phone, note: form.note, techspheres: form.techspheres, consent_at: now.toISOString() }),
    });
    const inserted = await ins.json() as { id: string }[];
    if (!ins.ok || !Array.isArray(inserted) || !inserted[0]) {
      console.error('report-request:insert-failed', requestId, JSON.stringify(inserted).slice(0, 300));
      return json(req, 500, { error: 'store_failed' });
    }
    const requestRowId = inserted[0].id;

    const from = env('REPORT_FROM', 'ExitIQ <onboarding@resend.dev>');
    const testSender = /@resend\.dev>?\s*$/i.test(from);
    const to = env('REPORT_TO', 'exitiq@atares.team').split(',').map((s) => s.trim()).filter(Boolean);
    const team = await sendMail({
      from, to, reply_to: form.email, subject: teamSubject(form),
      html: teamEmailHtml(form, ctx, answers, result, { assessmentId, requestedAt: now }),
      ...(xlsx ? { attachments: [{ filename: `ExitIQ_Massnahmenplan_${(form.company || form.name).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 60)}.xlsx`, content: xlsx }] } : {}),
    });
    // Jan, Dez. 2026: the requester first gets the Checkliste Exit-Vorbereitung, the individual report follows.
    const checklist = team.error || testSender ? null : await checklistAttachment();
    const confirm = team.error || testSender ? { id: null, error: null } : await sendMail({
      from, to: [form.email], reply_to: 'exitiq@atares.team', subject: USER_SUBJECT, html: userEmailHtml(form), text: userEmailText(form),
      ...(checklist ? { attachments: [checklist] } : {}),
    });

    await rest(`report_requests?id=eq.${requestRowId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: team.error ? 'send_failed' : 'sent', team_email_id: team.id, user_email_id: confirm.id, error: team.error ?? confirm.error }),
    });
    if (team.error) {
      console.error('report-request:team-mail-failed', requestId, team.error);
      return json(req, 502, { error: 'send_failed', message: 'Die Anfrage konnte gerade nicht versendet werden. Bitte versuchen Sie es später erneut.' });
    }
    // Affinity (optional, never blocks the request).
    if (env('AFFINITY_API_KEY')) {
      try {
        const aff = await toAffinity(form, result);
        await rest(`report_requests?id=eq.${requestRowId}`, { method: 'PATCH', body: JSON.stringify({ affinity_person_id: aff.personId, affinity_error: aff.error }) });
      } catch (e) {
        console.error('report-request:affinity-failed', requestId, String(e));
      }
    }
    return json(req, 200, { ok: true, confirmationSent: !testSender && !confirm.error });
  } catch (e) {
    console.error('report-request:error', requestId, String(e));
    return json(req, 500, { error: 'internal' });
  }
});
