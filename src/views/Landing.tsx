import { useEffect, useState } from 'react';
import { navigate } from '../App';
import { Brand } from '../components/ui';
import { contextComplete } from '../lib/journey';
import { imprintUrl, privacyUrl } from '../lib/links';
import { markLandingEntry } from '../lib/remote';
import { hasProgress, useAssessment } from '../lib/store';

/*
 * Start page (Florian's mock-up "261202_ExitIQ_Frontpage_Claude"): header,
 * hero with the info box "Gut zu wissen", section "Worum es geht", closing
 * section and footer. The German texts are final and copied exactly.
 */

const FACTS: [string, string][] = [['~40', 'Fragen'], ['8', 'Kapitel'], ['15', 'Minuten'], ['3', 'Werte']];

const INFO: [string, string][] = [
  ['Warum rund 40 Fragen?', 'Ein Käufer prüft vor dem Kauf Hunderte Punkte. ExitIQ konzentriert sich auf die rund 40, die am häufigsten über Preis und Erfolg eines Verkaufs entscheiden. Mit weniger Fragen wäre das Bild zu ungenau.'],
  ['Nur Fragen, die zu Ihnen passen', 'Je nach Situation sind es zwischen 35 und 50. Was für Ihr Unternehmen nicht gilt, wird gar nicht erst gefragt.'],
  ['Schnell zu beantworten', 'Jede Frage hat drei Antworten von „Nein“ bis „Ja“. Sie brauchen keine Zahlen und keine Unterlagen. Offene Antworten zählen nicht gegen Sie.'],
  ['Zwischenergebnis nach der Hälfte', 'Nach Kapitel 4 sehen Sie ein erstes Ergebnis. Ihr Stand bleibt in diesem Browser gespeichert, Sie können jederzeit später weitermachen.'],
];

const VALUES: [string, string][] = [
  ['Strategische Klarheit', 'Wissen Sie, was Sie mit dem Verkauf erreichen wollen, und passt der Zeitplan dazu?'],
  ['Operative Übertragbarkeit', 'Läuft Ihr Unternehmen auch ohne Sie, mit treuen Kunden und einem starken Team?'],
  ['Transaktionsvorbereitung', 'Sind Zahlen, Verträge und Steuern bereit für die Prüfung durch einen Käufer?'],
];

export default function Landing() {
  const state = useAssessment();
  const resumable = hasProgress(state) && contextComplete(state.ctx);
  const [video, setVideo] = useState(true);

  useEffect(() => {
    document.title = 'ExitIQ von atares M&A';
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) setVideo(false);
  }, []);

  const resume = () => navigate('/assessment');
  const startCta = () => {
    markLandingEntry();
    navigate('/assessment');
  };

  return (
    <div style={{ background: 'var(--white)' }}>
      <header className="site-header">
        <div className="wrap site-header-inner">
          <Brand />
          {resumable
            ? <button type="button" className="btn btn-ghost btn-sm" onClick={resume}>Einschätzung fortsetzen</button>
            : <button type="button" className="btn btn-lime btn-sm header-start" onClick={startCta}>Einschätzung starten</button>}
        </div>
      </header>

      <main id="main">
        <section id="top" className="hero">
          {video && <video src="/media/hero-loop.mp4" poster="/media/bg-dark.jpg" autoPlay muted loop playsInline aria-hidden="true" />}
          <div className="wrap hero-grid">
            <div className="hero-copy">
              <div className="kicker fade-up">Kostenlose Exit-Readiness-Selbsteinschätzung</div>
              <h1 className="fade-up">Sehen Sie Ihr Unternehmen mit den Augen eines Käufers.</h1>
              <p className="lead hero-lead fade-up">Irgendwann stellt sich jedem Unternehmer die Frage, wie es mit seiner Firma weitergeht. ExitIQ zeigt Ihnen, wie gut Ihr Unternehmen heute auf einen Verkauf oder eine Nachfolge vorbereitet ist und was Sie als Nächstes tun sollten.</p>
              <div className="hero-actions fade-up">
                <button type="button" className="btn btn-lime btn-lg" onClick={startCta}>Einschätzung starten <span aria-hidden="true">→</span></button>
                <a href="#worum-es-geht" className="btn btn-ghost btn-lg">Worum es geht</a>
              </div>
              <div className="hero-checks fade-up">
                <span>Kostenlos und vertraulich</span>
                <span>Etwa 15 Minuten</span>
                <span>Jederzeit pausieren</span>
              </div>
            </div>

            <aside className="glass info-box fade-up" aria-labelledby="info-title">
              <h2 id="info-title" className="info-title"><span className="dot" aria-hidden="true" />Gut zu wissen, bevor Sie starten</h2>
              <div className="facts">
                {FACTS.map(([n, l]) => <div key={l} className="fact"><strong>{n}</strong><span>{l}</span></div>)}
              </div>
              <ul className="info-list">
                {INFO.map(([t, b]) => <li key={t}><b>{t}</b>{b}</li>)}
              </ul>
            </aside>
          </div>
        </section>

        <section id="worum-es-geht" aria-labelledby="about-title">
          <div className="wrap section two-col worum">
            <div className="story">
              <div className="kicker dark">Worum es geht</div>
              <h2 className="h2" id="about-title">Ein Käufer prüft <span className="hl">mehr als die Zahlen.</span></h2>
              <p>Wer ein Unternehmen kauft, will wissen, ob es auch ohne den heutigen Inhaber läuft, ob die Zahlen stimmen und ob es Risiken gibt, die den Preis drücken.</p>
              <p>Genau diese Fragen stellt Ihnen ExitIQ, in einfacher Sprache und ohne Fachbegriffe. So erkennen Sie früh, wo Ihr Unternehmen schon gut aufgestellt ist und wo sich die Vorbereitung vor einem Verkauf noch lohnt.</p>
              <p>Am Ende erhalten Sie drei Werte und einen Plan mit den wichtigsten nächsten Schritten, sortiert nach Dringlichkeit.</p>
            </div>
            <div className="value-cards">
              {VALUES.map(([t, b], i) => (
                <div key={t} className="value-card">
                  <span className="num">0{i + 1}</span>
                  <h3>{t}</h3>
                  <p>{b}</p>
                </div>
              ))}
              <p className="values-note">Jeder Wert reicht von 0 bis 100. Bewusst gibt es keine Gesamtnote und keine Unternehmensbewertung.</p>
            </div>
          </div>
        </section>

        <section className="closing-section">
          <div className="wrap closing-wrap">
          <div className="closing banner-card">
            <h2 className="h2">In etwa 15 Minuten wissen Sie, wo Sie stehen.</h2>
            <p className="lead">Kostenlos und vertraulich. Ein Gespräch mit atares ist eine freiwillige, getrennte Entscheidung.</p>
            <div><button type="button" className="btn btn-lime btn-lg" onClick={startCta}>Einschätzung starten <span aria-hidden="true">→</span></button></div>
            <p className="by-atares">Entwickelt von den M&amp;A-Beratern von atares, mit über 200 begleiteten Technologietransaktionen.</p>
          </div>
          </div>
        </section>
      </main>

      {/* Footer as on the atares website: dark gradient, link columns, address line. */}
      <footer className="site-foot">
        <div className="wrap">
          <div className="site-foot-grid">
            <nav aria-label="ExitIQ">
              <h2>ExitIQ</h2>
              <button type="button" className="link-plain" onClick={startCta}>Einschätzung starten</button>
              <a href="#worum-es-geht">Worum es geht</a>
            </nav>
            <nav aria-label="atares">
              <h2>atares</h2>
              <a href="https://atares.team">atares.team</a>
              <a href="mailto:atares@exitregeln.de">Kontakt</a>
            </nav>
            <nav aria-label="Rechtliches">
              <h2>Rechtliches</h2>
              <a href={imprintUrl()}>Impressum</a>
              <a href={privacyUrl()}>Datenschutzerklärung</a>
            </nav>
            <div className="site-foot-brand">
              <img src="/media/atares-logo-white.png" alt="atares" />
              <p>ExitIQ ist eine strukturierte Selbsteinschätzung. Sie ersetzt keine rechtliche, steuerliche oder finanzielle Beratung.</p>
            </div>
          </div>
          <p className="site-foot-line">atares GmbH · Prinz-Ludwig-Str. 7 · 80333 München · atares@exitregeln.de</p>
        </div>
      </footer>
    </div>
  );
}
