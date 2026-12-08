// Edge Function checklist-mail (Florian, Dez. 2026, items 3 and 10): after
// finishing ExitIQ the user can have a confirmation e-mail with the atares
// Checkliste Exit-Vorbereitung (PDF) attached sent to an address of their choice.
//
// Off until both are in place (then the app switch CHECKLIST_MAIL_ENABLED goes on):
//   - a sender on a domain verified in Resend (REPORT_FROM, e.g. "atares ExitIQ <exitiq@exitiq.atares.team>");
//     the Resend test sender onboarding@resend.dev can only deliver to the account owner;
//   - the checklist PDF (without the Düsseldorf address and Instagram) at CHECKLIST_PDF_URL.
//
// Secrets: RESEND_API_KEY, REPORT_FROM, CHECKLIST_PDF_URL (default: /media/Checkliste_Exit-Vorbereitung.pdf on the
// app), ALLOWED_ORIGINS. The caller must be signed in (anonymous session) and own the assessment.
// At most 3 mails per user within 24 hours. The text is fixed; nothing the user types is put into it.

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const env = (k: string, d = '') => Deno.env.get(k) ?? d;
const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
const ORIGINS = 'https://exitiq-atares.vercel.app,https://exitregeln.de,https://www.exitregeln.de,https://exitiq.atares.team,http://localhost:5173,http://localhost:4173';

function cors(req: Request): Record<string, string> {
  const allowed = env('ALLOWED_ORIGINS', ORIGINS).split(',').map((s) => s.trim());
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}
const json = (req: Request, status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });

async function rest(path: string, init: RequestInit = {}): Promise<Response> {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, { ...init, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
}

function b64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const SUBJECT = 'Ihre ExitIQ-Selbsteinschätzung ist eingegangen';
const HTML = `<!DOCTYPE html><html lang="de"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:24px;background:#f4f6f8;font-family:Aptos,'Segoe UI',Arial,sans-serif;color:#002336">
<div style="max-width:600px;margin:0 auto;background:#fff;padding:28px;border-radius:12px;font-size:15px;line-height:1.6">
<p>Guten Tag,</p>
<p>vielen Dank, dass Sie ExitIQ ausgefüllt haben. Ihre Antworten sind bei uns eingegangen.</p>
<p>Im Anhang finden Sie unsere <b>Checkliste Exit-Vorbereitung</b>. Sie ergänzt Ihren Maßnahmenplan aus ExitIQ und zeigt, was Käufer typischerweise prüfen.</p>
<p>Ihre Selbsteinschätzung und Ihr Maßnahmenplan bleiben in ExitIQ für Sie abrufbar. Bei Fragen erreichen Sie uns unter <a href="mailto:exitiq@atares.team" style="color:#007775">exitiq@atares.team</a>.</p>
<p>Mit freundlichen Grüßen<br>Ihr atares-Team</p>
<p style="font-size:12px;color:#324e5e;margin-top:24px">Sie erhalten diese E-Mail, weil diese Adresse in ExitIQ angegeben wurde. Falls Sie das nicht waren, können Sie diese E-Mail ignorieren.</p>
</div></body></html>`;
const TEXT = 'Guten Tag,\n\nvielen Dank, dass Sie ExitIQ ausgefüllt haben. Ihre Antworten sind bei uns eingegangen.\n\nIm Anhang finden Sie unsere Checkliste Exit-Vorbereitung.\n\nBei Fragen erreichen Sie uns unter exitiq@atares.team.\n\nMit freundlichen Grüßen\nIhr atares-Team';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'method_not_allowed' });
  try {
    const from = env('REPORT_FROM', 'ExitIQ <onboarding@resend.dev>');
    if (!env('RESEND_API_KEY') || /@resend\.dev>?\s*$/i.test(from)) return json(req, 503, { error: 'not_configured', message: 'Der E-Mail-Versand ist noch nicht eingerichtet.' });

    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const userRes = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: `Bearer ${token}` } });
    const user = userRes.ok ? await userRes.json() as { id?: string } : {};
    if (!user.id) return json(req, 401, { error: 'unauthorized' });

    const body = await req.json().catch(() => null) as { assessmentId?: unknown; email?: unknown; consent?: unknown } | null;
    const assessmentId = typeof body?.assessmentId === 'string' && /^[0-9a-f-]{36}$/i.test(body.assessmentId) ? body.assessmentId : null;
    const email = typeof body?.email === 'string' ? body.email.trim() : '';
    if (!assessmentId) return json(req, 400, { error: 'bad_request' });
    if (!EMAIL_RE.test(email) || email.length > 200) return json(req, 400, { error: 'invalid', message: 'Bitte geben Sie eine gültige E-Mail-Adresse an.' });
    if (body?.consent !== true) return json(req, 400, { error: 'consent_required', message: 'Bitte bestätigen Sie die Einwilligung.' });

    const rows = await (await rest(`assessments?id=eq.${assessmentId}&select=owner_id`)).json() as { owner_id: string }[];
    if (!Array.isArray(rows) || rows[0]?.owner_id !== user.id) return json(req, 403, { error: 'forbidden' });

    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const recent = await (await rest(`checklist_mails?select=id&owner_id=eq.${user.id}&created_at=gte.${encodeURIComponent(since)}`)).json() as unknown[];
    if (Array.isArray(recent) && recent.length >= 3) return json(req, 429, { error: 'rate_limited', message: 'Sie haben die Checkliste heute bereits mehrfach angefordert.' });

    const pdfUrl = env('CHECKLIST_PDF_URL', 'https://exitiq-atares.vercel.app/media/Checkliste_Exit-Vorbereitung.pdf');
    const pdf = await fetch(pdfUrl);
    if (!pdf.ok || !(pdf.headers.get('content-type') ?? '').includes('pdf')) return json(req, 503, { error: 'not_configured', message: 'Die Checkliste ist noch nicht hinterlegt.' });
    const content = b64(await pdf.arrayBuffer());

    const ins = await rest('checklist_mails', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ assessment_id: assessmentId, owner_id: user.id, email }) });
    const row = (await ins.json() as { id: string }[])[0];
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [email], reply_to: 'exitiq@atares.team', subject: SUBJECT, html: HTML, text: TEXT, attachments: [{ filename: 'atares_Checkliste_Exit-Vorbereitung.pdf', content }] }),
    });
    const out = await res.json().catch(() => ({})) as { id?: string; message?: string };
    if (row) await rest(`checklist_mails?id=eq.${row.id}`, { method: 'PATCH', body: JSON.stringify({ status: res.ok ? 'sent' : 'send_failed', email_id: out.id ?? null, error: res.ok ? null : (out.message ?? `HTTP ${res.status}`).slice(0, 500) }) });
    if (!res.ok) return json(req, 502, { error: 'send_failed', message: 'Die E-Mail konnte gerade nicht versendet werden. Bitte versuchen Sie es später erneut.' });
    return json(req, 200, { ok: true });
  } catch (e) {
    console.error('checklist-mail:error', String(e));
    return json(req, 500, { error: 'internal' });
  }
});
