import { useState } from 'react';
import { formatDate } from '../../lib/i18n';
import { privacyUrl } from '../../lib/links';
import { LIMITS, validateForm } from '../../lib/reportEmail';
import { submitReportRequest, useAssessment } from '../../lib/store';

/** On since 04.12.2026: test request sent via Resend to atares@exitregeln.de. */
export const REPORT_REQUEST_ENABLED = true;

/**
 * "Ausführlichen Bericht anfordern": contact details and consent. The atares
 * team receives the answers, values and plan by email and prepares the
 * report and replies to the given address.
 */
export function ReportRequest() {
  const s = useAssessment();
  const done = s.reportRequested;
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', company: '', phone: '', note: '' });
  const [consent, setConsent] = useState(false);
  const [techspheres, setTechspheres] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = validateForm({ ...form, techspheres });
    if ('error' in v) { setError(v.error); return; }
    if (!consent) { setError('Bitte bestätigen Sie die Einwilligung.'); return; }
    setBusy(true);
    setError(null);
    const res = await submitReportRequest(v.form);
    setBusy(false);
    if (!res.ok) setError(res.message);
    else setOpen(false);
  };

  return (
    <section className="report-req no-print" aria-labelledby="report-req-title">
      <div className="report-req-head">
        <h2 className="h3" id="report-req-title">Ausführlichen Bericht anfordern</h2>
        <p>Sie erhalten sofort unsere Checkliste Exit-Vorbereitung per E-Mail. Danach erstellt das atares-Team aus Ihren Antworten Ihre individuelle Auswertung mit Einordnung und Empfehlungen, in der Regel innerhalb von zwei Werktagen. Kostenlos und unverbindlich.</p>
      </div>

      {done && !open ? (
        <div className="report-req-done" role="status">
          <p><b>Vielen Dank, Ihre Anfrage ist bei atares eingegangen</b> ({formatDate(new Date(done.at))}). {done.checklistSent ? `Unsere Checkliste Exit-Vorbereitung ist an ${done.email} unterwegs, Ihre individuelle Auswertung folgt in der Regel innerhalb von zwei Werktagen.` : `Wir melden uns unter ${done.email} bei Ihnen.`}</p>
          <button type="button" className="link-btn" onClick={() => setOpen(true)}>Erneut anfordern</button>
        </div>
      ) : !open ? (
        <div><button type="button" className="btn btn-navy" onClick={() => setOpen(true)}>Bericht anfordern</button></div>
      ) : (
        <form className="report-req-form" onSubmit={submit} noValidate>
          <div className="report-req-grid">
            <label>Name *<input className="input input-light" required maxLength={LIMITS.name} autoComplete="name" value={form.name} onChange={set('name')} /></label>
            <label>E-Mail *<input className="input input-light" type="email" required maxLength={LIMITS.email} autoComplete="email" value={form.email} onChange={set('email')} /></label>
            <label>Unternehmen<input className="input input-light" maxLength={LIMITS.company} autoComplete="organization" value={form.company} onChange={set('company')} /></label>
            <label>Telefon<input className="input input-light" type="tel" maxLength={LIMITS.phone} autoComplete="tel" value={form.phone} onChange={set('phone')} /></label>
          </div>
          <label>Möchten Sie uns noch etwas mitteilen?<textarea className="input input-light" rows={3} maxLength={LIMITS.note} value={form.note} onChange={set('note')} /></label>
          <label className="report-req-consent">
            <input type="checkbox" checked={techspheres} onChange={(e) => setTechspheres(e.target.checked)} />
            <span>Ich möchte mich auch für <b>TechSpheres</b> registrieren, den monatlichen Newsletter von atares mit Deals, Bewertungen und Analysen aus B2B Industrial Tech. (optional)</span>
          </label>
          <label className="report-req-consent">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>Ich bin einverstanden, dass atares meine Angaben sowie meine Antworten und Ergebnisse aus ExitIQ verarbeitet, um den Bericht zu erstellen und mich dazu zu kontaktieren. Details in der <a href={privacyUrl()}>Datenschutzerklärung</a>. *</span>
          </label>
          {error && <p className="report-req-error" role="alert">{error}</p>}
          <div className="report-req-actions">
            <button type="submit" className="btn btn-navy" disabled={busy} aria-busy={busy}>{busy ? 'Wird gesendet …' : 'Bericht anfordern'}</button>
            <button type="button" className="btn btn-outline" onClick={() => { setOpen(false); setError(null); }}>Abbrechen</button>
          </div>
          <p className="report-req-note">* Pflichtangaben. Ihre Antworten, Werte und Ihr Maßnahmenplan werden an atares@exitregeln.de übermittelt.</p>
        </form>
      )}
    </section>
  );
}
