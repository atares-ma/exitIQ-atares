import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { navigate } from '../../App';
import { ReportIcon, TalkIcon } from '../../components/ui';
import { contactMailto, CONTACT_EMAIL } from '../../lib/links';
import { fileDate, formatDate } from '../../lib/i18n';
import { track } from '../../lib/remote';
import { deleteEverything, go, openQuestion, recordResult, taskMetaOf, updateTasks, useAssessment, type TaskStatus } from '../../lib/store';
import { PROFILE_NAMES, QUESTION_BY_ID, ROUTE_LABELS } from '../../model/catalogue';
import { HORIZON_OPTIONS, labelOf } from '../../model/options';
import { buildResult, type Task } from '../../model/plan';
import { HORIZON_LABEL, type Horizon } from '../../model/measures';
import { MASTER_THRESHOLDS } from '../../model/masterscore';
import { intentLabel } from '../../model/routing';
import { CHECKLIST_MAIL_ENABLED, ChecklistMail } from './ChecklistMail';
import { REPORT_REQUEST_ENABLED, ReportRequest } from './ReportRequest';
import { ValueCard } from './Values';

const STATUS: Record<TaskStatus, string> = { open: 'Offen', in_progress: 'In Arbeit', done: 'Erledigt' };

export function Result() {
  const s = useAssessment();
  const r = useMemo(() => buildResult(s.ctx, s.answers), [s.ctx, s.answers]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    recordResult();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(r.dimensions.map((d) => [d.displayIndex, d.status])), r.tasks.length]);

  // Printing shows every chapter group.
  useEffect(() => {
    let previous = document.title;
    const before = () => {
      document.querySelectorAll<HTMLDetailsElement>('details.plan-group').forEach((d) => { d.open = true; });
      previous = document.title;
      document.title = `${fileDate()}_ExitIQ_Maßnahmenplan`;
    };
    const after = () => { document.title = previous; };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);

  const chips = [
    PROFILE_NAMES[r.score.profile],
    ...s.ctx.intents.map((i) => intentLabel(s.ctx, i)),
    labelOf(HORIZON_OPTIONS, s.ctx.horizon),
    ...r.activeModules.map((m) => ROUTE_LABELS[m]),
  ];
  const critical = r.tasks.filter((t) => t.kind === 'critical');
  const docsDone = r.checklist.filter((c) => taskMetaOf(s, c.key).status === 'done').length;

  const download = async () => {
    setExporting(true);
    try {
      const { exportActionPlanXlsx } = await import('../../lib/exportXlsx');
      await exportActionPlanXlsx({ result: r, ctx: s.ctx, answers: s.answers, tasks: s.tasks, chips });
      track('export', s.remoteId, { stage: 'RESULT' });
    } finally {
      setExporting(false);
    }
  };

  const statusSelect = (key: string, name: string) => {
    const value = taskMetaOf(s, key).status;
    return (
      <>
        <span className="print-only task-print-status">{STATUS[value]}</span>
        <select className="input input-light no-print task-status" aria-label={`Status von ${name}`} value={value}
          onChange={(e) => updateTasks([key], { status: e.target.value as TaskStatus })}>
          {(Object.keys(STATUS) as TaskStatus[]).map((k) => <option key={k} value={k}>{STATUS[k]}</option>)}
        </select>
      </>
    );
  };

  const taskBody = (t: Task) => (
    <>
      <b className="task-title">{t.title}</b>
      {t.reason && <span className="task-reason">{t.reason}</span>}
      <div className="task-facts">
        <span>Zeitpunkt (Vorschlag): {t.suggestedTiming}</span>
        {t.waitingFor.length > 0 && <span>Wartet auf: {t.waitingFor.map((id) => QUESTION_BY_ID[id].name).join(', ')}</span>}
      </div>
      {t.evidence && <span className="task-evidence"><b>Nachweis:</b> {t.evidence}</span>}
    </>
  );
  const taskSide = (t: Task) => (
    <div className="task-side">
      {statusSelect(t.key, t.title)}
      {t.questionIds[0] && QUESTION_BY_ID[t.questionIds[0]] && (
        <button type="button" className="link-btn no-print" onClick={() => openQuestion(t.questionIds[0], 'result')}>Frage öffnen</button>
      )}
      {(t.kind === 'setting') && <button type="button" className="link-btn no-print" onClick={() => go('setup2')}>Einstellungen</button>}
      {(t.kind === 'scope') && <button type="button" className="link-btn no-print" onClick={() => go('context')}>Angaben ändern</button>}
    </div>
  );

  return (
    <main style={{ flex: 1 }}>
      <div className="print-only print-masthead" aria-hidden="true">
        <img src="/media/atares-logo-full-navy.png" alt="" />
        <div><b>ExitIQ Maßnahmenplan</b><span>{formatDate()}</span></div>
      </div>
      <section className="result-hero">
        <div className="wrap" style={{ padding: '44px 24px 36px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <span className="kicker">Ihr Ergebnis vom {formatDate()}</span>
          <h1 className="h1" style={{ color: 'var(--white)', maxWidth: 900 }}>
            {r.dataStatus === 'data_complete' ? 'Ihre Selbsteinschätzung ist vollständig.' : 'Ihr Ergebnis und Ihre nächsten Schritte.'}
          </h1>
          <div className="chips">
            {chips.map((c) => <span key={c} className="pill hero-chip">{c}</span>)}
            <button type="button" className="btn btn-ghost btn-sm no-print" onClick={() => go('overview')}>Angaben ansehen</button>
          </div>
          <div className={`master master-${r.master?.level ?? 0}`}>
            <span className="master-k">Gesamteinschätzung</span>
            {r.master
              ? <><b className="master-v">{r.master.label}</b>
                  {r.master.levelFromKnockouts > r.master.levelFromScores && <span className="master-n">Begrenzt durch {r.master.knockoutsAt0.length + r.master.knockoutsAt50.length === 1 ? 'eine Grundvoraussetzung' : 'mehrere Grundvoraussetzungen'}: {[...r.master.knockoutsAt0, ...r.master.knockoutsAt50].map((id) => QUESTION_BY_ID[id].name).join(', ')}</span>}</>
              : <span className="master-n">Erscheint, sobald alle drei Werte feststehen.</span>}
          </div>
          <div className="hero-ctas no-print">
            {REPORT_REQUEST_ENABLED && (
              <a href="#report-req" className="hero-cta" onClick={() => track('stage_view', s.remoteId, { stage: 'CTA_HERO' })}>
                <span className="hero-cta-icon"><ReportIcon /></span>
                Ihre individuelle Auswertung von atares – kostenlos anfordern <span aria-hidden="true">→</span>
              </a>
            )}
            <a href={contactMailto()} title={CONTACT_EMAIL} className="hero-cta hero-cta-talk" onClick={() => track('contact_request', s.remoteId, { stage: 'RESULT_DIRECT' })}>
              <span className="hero-cta-icon"><TalkIcon /></span>
              Lieber direkt sprechen? Gespräch vereinbaren
            </a>
          </div>
          <ul className="glance">
            <li className={critical.length ? 'alert' : ''}>
              <a href="#steps-title"><b>{critical.length}</b> {critical.length === 1 ? 'kritische Voraussetzung' : 'kritische Voraussetzungen'}</a>
            </li>
            <li><a href="#steps-title"><b>{r.tasks.length}</b> {r.tasks.length === 1 ? 'Aufgabe' : 'Aufgaben'}</a></li>
            <li><a href="#docs-title"><b>{r.checklist.length}</b> {r.checklist.length === 1 ? 'Unterlage' : 'Unterlagen'}</a></li>
          </ul>
        </div>
      </section>

      <div className="result-body">
        <div className="wrap" style={{ padding: '44px 24px 64px', display: 'flex', flexDirection: 'column', gap: 56 }}>
          <section className="rsec" aria-labelledby="values-title">
            <SectionHead n={1} id="values-title" title="Ihre drei Werte" sub="Jeder Wert zeigt, wie gut ein Bereich auf einen Verkauf vorbereitet ist, von 0 bis 100. Zusammen mit den Grundvoraussetzungen ergeben sie die Gesamteinschätzung oben." />
            {r.scopeOpenNote && (
              <p className="scope-note" role="note">Ihr Verkaufsumfang ist noch offen. Verkaufen Sie nur einen Teil, kommen bis zu 7 Fragen hinzu, und die Werte können sich ändern.</p>
            )}
            <div className="dim-grid">
              {r.dimensions.map((d) => <ValueCard key={d.key} d={d} score={r.score} returnTo="result" light />)}
            </div>
          </section>

          <section className="rsec" aria-labelledby="steps-title">
            <SectionHead n={2} id="steps-title" title="Ihre fünf wichtigsten Schritte" sub="Zuerst kritische Voraussetzungen, dann nach Zeitpunkt und Wirkung auf Ihre Werte." />
            {r.topSteps.length === 0 ? (
              <div className="steps-none">Keine offenen Aufgaben. Alle Fragen sind mit der besten Aussage beantwortet.</div>
            ) : (
              <ol className="top-steps">
                {r.topSteps.map((t, i) => (
                  <li key={t.key} className={`top-step${t.kind === 'critical' ? ' top-step-critical' : ''}`}>
                    <span className="step-n" aria-hidden="true">{i + 1}</span>
                    <div className="task-main">
                      {t.kind === 'critical' && <span className="pill crit-pill">Kritisch</span>}
                      {taskBody(t)}
                    </div>
                    {taskSide(t)}
                  </li>
                ))}
              </ol>
            )}
          </section>

          {REPORT_REQUEST_ENABLED && <ReportRequest level={r.master?.level ?? 0} adviserMissing={r.adviserNote} />}

          <MeasureSection r={r} />

          {r.groups.length > 0 && (
            <section className="rsec" aria-labelledby="more-title">
              <SectionHead n={4} id="more-title" title="Weitere Aufgaben nach Kapitel" sub={`${r.tasks.length - r.topSteps.length} weitere Aufgaben. Öffnen Sie ein Kapitel, um sie zu sehen.`} />
              <div className="plan-groups">
                {r.groups.map((g) => (
                  <details key={g.title} className="plan-group">
                    <summary><span>{g.chapter != null ? `Kapitel ${g.chapter + 1}: ` : ''}{g.title}</span><span className="plan-group-n">{g.tasks.length}</span></summary>
                    <div className="task-list">
                      {g.tasks.map((t) => (
                        <div key={t.key} className="task task-2col">
                          <div className="task-main">{taskBody(t)}</div>
                          {taskSide(t)}
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            </section>
          )}

          {r.checklist.length > 0 && (
            <section className="rsec" aria-labelledby="docs-title">
              <SectionHead n={r.groups.length ? 5 : 4} id="docs-title" title="Unterlagen bereithalten" sub={`Checkliste ohne Einfluss auf Ihre Werte · ${docsDone} von ${r.checklist.length} erledigt`} />
              <ul className="checklist">
                {r.checklist.map((c) => {
                  const done = taskMetaOf(s, c.key).status === 'done';
                  return (
                    <li key={c.key}>
                      <label>
                        <input type="checkbox" checked={done} onChange={() => updateTasks([c.key], { status: done ? 'open' : 'done' })} />
                        <span>{c.title}{c.waitingFor.length > 0 && <span className="task-wait"> · wartet auf: {c.waitingFor.map((id) => QUESTION_BY_ID[id].name).join(', ')}</span>}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {CHECKLIST_MAIL_ENABLED && <ChecklistMail />}

          <section className="next-card no-print" aria-labelledby="next-title">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 520 }}>
              <h2 className="h3" id="next-title">Wie geht es weiter?</h2>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: 'rgba(255,255,255,0.84)' }}>Ihre Antworten sind gespeichert. Sie können jederzeit zurückkehren, Antworten ändern und den Plan als PDF oder Excel mitnehmen.</p>
            </div>
            <div className="next-actions">
              {REPORT_REQUEST_ENABLED && !s.reportRequested && (
                <a href="#report-req" className="btn btn-lime" onClick={() => track('stage_view', s.remoteId, { stage: 'CTA_NEXT' })}>Auswertung anfordern</a>
              )}
              <button type="button" className={`btn ${REPORT_REQUEST_ENABLED && !s.reportRequested ? 'btn-ghost' : 'btn-lime'}`} onClick={() => go('deep', { qIdx: 0 })}>Antworten ansehen</button>
              <button type="button" className="btn btn-ghost" onClick={() => window.print()}>Als PDF speichern</button>
              <button type="button" className="btn btn-ghost" onClick={download} disabled={exporting} aria-busy={exporting}>Excel herunterladen</button>
            </div>
          </section>

          <footer className="result-foot">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 760 }}>
              <b style={{ fontSize: 13 }}>Was ExitIQ bewusst nicht zeigt</b>
              <span>Keine Unternehmensbewertung, keine Verkaufswahrscheinlichkeit. Die Werte beschreiben die Vorbereitung, nicht den Preis.</span>
              <span>ExitIQ ist eine strukturierte Selbsteinschätzung. Sie ersetzt keine rechtliche, steuerliche oder finanzielle Beratung.</span>
            </div>
            <div className="print-only print-sources">
              <span>Quellen: ExitIQ-Selbsteinschätzung, Angaben des Nutzers.</span>
              <span>Notizen: 1) Modell {r.versions.catalogue}, {r.versions.scoring}. 2) Zeitangaben sind Planungsvorschläge, keine rechtlichen Fristen.</span>
            </div>
            <div className="no-print" style={{ marginLeft: 'auto' }}>
              {!confirmDelete ? (
                <button type="button" className="link-btn" onClick={() => setConfirmDelete(true)} style={{ color: 'var(--red)', fontWeight: 500 }}>Diese Einschätzung löschen</button>
              ) : (
                <span style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  Alle Angaben werden in diesem Browser und online gelöscht.
                  <button type="button" className="btn btn-sm" style={{ background: 'var(--red-strong)', color: 'var(--white)' }} onClick={async () => { await deleteEverything(); navigate('/'); }}>Löschen</button>
                  <button type="button" className="btn btn-sm btn-outline" onClick={() => setConfirmDelete(false)}>Abbrechen</button>
                </span>
              )}
            </div>
          </footer>
        </div>
      </div>
    </main>
  );
}

function SectionHead({ n, id, title, sub, children }: { n: number; id: string; title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="rsec-head">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 760 }}>
        <span className="rsec-num">{String(n).padStart(2, '0')}</span>
        <h2 className="h3" id={id}>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {children}
    </div>
  );
}

/** Action plan from the catalogue of measures (Checkliste Exit-Vorbereitung), by horizon and chapter. */
function MeasureSection({ r }: { r: ReturnType<typeof buildResult> }) {
  const [h, setH] = useState<Horizon | 'all'>('short');
  const plan = r.measures;
  const visible = (x: { h: Horizon; standard: boolean }) => h === 'all' || x.h === h || x.standard;
  return (
    <section className="rsec" aria-labelledby="measures-title" id="sec-measures">
      <SectionHead n={3} id="measures-title" title="Ihr Maßnahmenplan"
        sub={`Aus der atares Checkliste Exit-Vorbereitung, ausgelöst durch Ihre Antworten: ${plan.count.short} kurzfristige und ${plan.count.long} langfristige Maßnahmen.`} />
      <div className="chips no-print" role="group" aria-label="Zeithorizont">
        {(['short', 'long', 'all'] as const).map((k) => (
          <button key={k} type="button" className="filter-btn" aria-pressed={h === k} onClick={() => setH(k)}>
            {k === 'all' ? 'Alle' : HORIZON_LABEL[k]}
          </button>
        ))}
      </div>
      <div className="measure-chapters">
        {plan.chapters.map((ch) => {
          const sections = ch.sections.map((sec) => ({ ...sec, measures: sec.measures.filter(visible) })).filter((sec) => sec.measures.length);
          if (!sections.length) return null;
          return (
            <div key={ch.title} className="measure-chapter">
              <h3 className="measure-ch-title">{ch.title}</h3>
              {sections.map((sec) => (
                <div key={sec.code} className="measure-sec">
                  {sec.sub && <h4 className="measure-sub">{sec.sub}</h4>}
                  {!sec.asked && <p className="measure-note">In ExitIQ nicht abgefragt. Diese Maßnahmen empfehlen wir als Standard für die Vorbereitung.</p>}
                  <ul className="measure-list">
                    {sec.measures.map((m) => (
                      <li key={m.id} className="measure">
                        <span className={`measure-h measure-h-${m.h}`}>{m.h === 'short' ? '3–12 Mon.' : '12–36 Mon.'}</span>
                        <div>
                          <p className="measure-text">{m.text}</p>
                          {m.sources.length > 0 && <p className="measure-src">Aus Ihrer Antwort zu: {m.sources.join(', ')}</p>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <p className="rsec-note">Gesamteinschätzung: Transaktionsbereit ab einem Gesamtwert von {MASTER_THRESHOLDS.S1} und keinem Bereich unter {MASTER_THRESHOLDS.S2}; in 3 bis 12 Monaten ab {MASTER_THRESHOLDS.S3} und keinem Bereich unter {MASTER_THRESHOLDS.S4}. Offene Grundvoraussetzungen (K.O.-Fragen) begrenzen das Ergebnis.</p>
    </section>
  );
}
