// Sending e-mail from the Edge Functions. Two routes:
//  - Strato (preferred, Dez. 2026): SMTP over SSL on port 465. Supabase blocks ports 25 and 587,
//    465 is allowed. Secrets: SMTP_HOST (smtp.strato.de), SMTP_PORT (465), SMTP_USER (the mailbox,
//    e.g. bericht@exitregeln.de), SMTP_PASS (its password). REPORT_FROM must use that mailbox.
//  - Resend (fallback when no SMTP_HOST is set): RESEND_API_KEY.
// The payload uses the Resend field names; attachments carry base64 content.

// @ts-ignore Deno resolves npm: specifiers at runtime.
import nodemailer from 'npm:nodemailer@6.9.16';

declare const Deno: { env: { get(k: string): string | undefined } };
const env = (k: string, d = '') => Deno.env.get(k) ?? d;

export interface MailPayload {
  from: string;
  to: string[];
  reply_to?: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: { filename: string; content: string }[];
}

export const usesSmtp = () => !!env('SMTP_HOST');

/** True when mails can only reach the account owner (Resend test sender) or nothing is configured. */
export function onlyTestDelivery(from: string): boolean {
  if (usesSmtp()) return false;
  return !env('RESEND_API_KEY') || /@resend\.dev>?\s*$/i.test(from);
}

export function mailConfigured(): boolean {
  return usesSmtp() ? !!env('SMTP_USER') && !!env('SMTP_PASS') : !!env('RESEND_API_KEY');
}

let transport: { sendMail(o: Record<string, unknown>): Promise<{ messageId?: string }> } | null = null;

export async function sendMail(p: MailPayload): Promise<{ id: string | null; error: string | null }> {
  if (usesSmtp()) {
    try {
      transport ??= nodemailer.createTransport({
        host: env('SMTP_HOST'), port: Number(env('SMTP_PORT', '465')), secure: true,
        auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
      });
      const info = await transport!.sendMail({
        from: p.from, to: p.to.join(', '), replyTo: p.reply_to, subject: p.subject, html: p.html, text: p.text,
        attachments: (p.attachments ?? []).map((a) => ({ filename: a.filename, content: a.content, encoding: 'base64' })),
      });
      return { id: info.messageId ?? null, error: null };
    } catch (e) {
      return { id: null, error: String((e as Error)?.message ?? e).slice(0, 500) };
    }
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(p),
  });
  const body = await res.json().catch(() => ({})) as { id?: string; message?: string; name?: string };
  return res.ok ? { id: body.id ?? null, error: null } : { id: null, error: (body.message || body.name || `HTTP ${res.status}`).slice(0, 500) };
}
