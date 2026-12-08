import { useState } from 'react';
import { privacyUrl } from '../../lib/links';
import { requestChecklistMail } from '../../lib/remote';
import { syncAll, useAssessment } from '../../lib/store';
import { EMAIL_RE } from '../../lib/reportEmail';

/**
 * Off until a sender domain is verified in Resend and the checklist PDF is in
 * place (Florian, Dez. 2026, items 3 and 10). Then set to true and deploy.
 */
export const CHECKLIST_MAIL_ENABLED = false;

/** After finishing: confirmation e-mail with the Checkliste Exit-Vorbereitung attached. */
export function ChecklistMail() {
  const s = useAssessment();
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) { setMsg({ ok: false, text: 'Bitte geben Sie eine gültige E-Mail-Adresse an.' }); return; }
    if (!consent) { setMsg({ ok: false, text: 'Bitte bestätigen Sie die Einwilligung.' }); return; }
    setBusy(true);
    const synced = await syncAll();
    const res = synced && s.remoteId ? await requestChecklistMail(s.remoteId, email.trim()) : { ok: false as const, message: 'Ihre Antworten konnten gerade nicht online gesichert werden. Bitte versuchen Sie es erneut.' };
    setBusy(false);
    setMsg(res.ok ? { ok: true, text: `Vielen Dank. Die Bestätigung mit der Checkliste ist an ${email.trim()} unterwegs.` } : { ok: false, text: res.message });
  };

  return (
    <section className="report-req no-print" aria-labelledby="checklist-title">
      <div className="report-req-head">
        <h2 className="h3" id="checklist-title">Checkliste Exit-Vorbereitung per E-Mail</h2>
        <p>Sie erhalten eine Bestätigung, dass Ihre Antworten eingegangen sind, und unsere Checkliste Exit-Vorbereitung als PDF.</p>
      </div>
      {msg?.ok ? <p role="status" style={{ margin: 0 }}>{msg.text}</p> : (
        <form className="report-req-form" onSubmit={send} noValidate>
          <label>E-Mail *<input className="input input-light" type="email" required maxLength={200} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="report-req-consent">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>Ich bin einverstanden, dass atares meine E-Mail-Adresse verwendet, um mir die Bestätigung und die Checkliste zu senden. Details in der <a href={privacyUrl()}>Datenschutzerklärung</a>. *</span>
          </label>
          {msg && <p className="report-req-error" role="alert">{msg.text}</p>}
          <div className="report-req-actions">
            <button type="submit" className="btn btn-navy" disabled={busy} aria-busy={busy}>{busy ? 'Wird gesendet …' : 'Checkliste senden'}</button>
          </div>
        </form>
      )}
    </section>
  );
}
