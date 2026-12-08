// NOT USED since 08.12.2026: the original atares checklist (without Düsseldorf and Instagram) is sent instead.
// Builds public/media/Checkliste_Exit-Vorbereitung.pdf from the catalogue of measures
// (src/model/measures-data.ts, wording of the Checkliste Exit-Vorbereitung, approved by Jan).
// Run: npx tsx scripts/build-checklist-pdf.ts   (needs the preinstalled Playwright/Chromium)
import { readFileSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { MEASURES } from '../src/model/measures-data';
import { CHECKLIST_CHAPTERS } from '../src/model/measures';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const logo = `data:image/png;base64,${readFileSync('public/media/atares-logo-full-navy.png').toString('base64')}`;

const section = (h: 'short' | 'long') => CHECKLIST_CHAPTERS.map((ch) => {
  const items = MEASURES.filter((m) => ch.codes.includes(m.code) && m.h === h && m.code !== '');
  if (!items.length) return '';
  const subs = [...new Set(items.map((m) => m.sub))];
  return `<section class="ch"><h3>${esc(ch.title)}</h3>${subs.map((sub) => `${sub ? `<h4>${esc(sub)}</h4>` : ''}<ul>${items.filter((m) => m.sub === sub).map((m) => `<li><span class="box"></span><span>${esc(m.text)}</span></li>`).join('')}</ul>`).join('')}</section>`;
}).join('');

const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>
@page { size: A4; margin: 18mm 16mm 20mm; }
body { font-family: 'Noto Sans', Aptos, Arial, sans-serif; color: #002336; font-size: 10.5pt; line-height: 1.45; margin: 0; }
.cover { height: 250mm; display: flex; flex-direction: column; justify-content: space-between; page-break-after: always; }
.cover img { width: 60mm; }
.cover h1 { font-weight: 300; font-size: 34pt; line-height: 1.1; color: #003e5f; margin: 0 0 6mm; }
.cover h1 span { color: #00a8a4; }
.cover p { font-size: 12pt; color: #323232; max-width: 150mm; font-weight: 300; }
.band { height: 6mm; border-radius: 3mm; background: linear-gradient(100deg, #00c3bf 0%, #007775 22%, #003e5f 58%, #002336 100%); }
h2 { font-weight: 300; font-size: 20pt; color: #003e5f; margin: 0 0 2mm; page-break-before: always; }
h2 + p { color: #323232; margin: 0 0 6mm; }
h3 { font-weight: 400; font-size: 13pt; color: #003e5f; margin: 6mm 0 2mm; border-bottom: 1px solid #00c3bf; padding-bottom: 1mm; }
h4 { font-size: 10pt; color: #007775; margin: 3mm 0 1mm; font-weight: 600; }
ul { list-style: none; margin: 0; padding: 0; }
li { display: flex; gap: 3mm; padding: 1.4mm 0; border-bottom: 1px solid #e3eaec; page-break-inside: avoid; }
.box { flex: none; width: 3.2mm; height: 3.2mm; border: 1px solid #003e5f; border-radius: 0.6mm; margin-top: 1mm; }
.ch { page-break-inside: auto; }
.intro p { color: #323232; }
.contact { margin-top: 10mm; padding: 5mm; border: 1px solid rgba(0,195,191,.45); border-radius: 2mm; background: #f2fbfb; }
</style></head><body>
<div class="cover">
  <img src="${logo}" alt="atares">
  <div>
    <h1>Checkliste<br><span>Exit-Vorbereitung</span></h1>
    <p>Was Käufer typischerweise prüfen und was Sie vor einem Verkauf oder einer Nachfolge angehen können: kurzfristig in 3 bis 12 Monaten und langfristig in 12 bis 36 Monaten.</p>
  </div>
  <div><div class="band"></div><p style="font-size:9pt;color:#324e5e;margin-top:4mm">atares GmbH · München · atares.team · exitiq@atares.team</p></div>
</div>
<div class="intro">
  <h2 style="page-break-before:avoid">So nutzen Sie diese Checkliste</h2>
  <p>Die Checkliste fasst die Maßnahmen zusammen, mit denen sich Unternehmen bei atares auf einen Verkauf vorbereiten. Sie ist nach Themen geordnet: Finanzen, Struktur, Recht, Digitalisierung, ESG, Marketing und Transaktionsdurchführung.</p>
  <p>Gehen Sie die Punkte in Ruhe durch und haken Sie ab, was bereits erledigt ist. Ihre persönliche Auswertung aus ExitIQ zeigt Ihnen zusätzlich, welche dieser Maßnahmen für Ihr Unternehmen am wichtigsten sind.</p>
  <div class="contact"><b>Fragen?</b> Schreiben Sie uns an exitiq@atares.team. Wir begleiten Unternehmer seit 2001 beim Verkauf, in der Nachfolge, bei Wachstumsfinanzierung und Zukauf.</div>
</div>
<h2>Teil 1: Kurzfristige Maßnahmen</h2><p>Umsetzbar in 3 bis 12 Monaten.</p>
${section('short')}
<h2>Teil 2: Langfristige Maßnahmen</h2><p>Umsetzbar in 12 bis 36 Monaten.</p>
${section('long')}
</body></html>`;

writeFileSync('/tmp/checklist.html', html);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.pdf({
  path: 'public/media/Checkliste_Exit-Vorbereitung.pdf', format: 'A4', printBackground: true,
  displayHeaderFooter: true, headerTemplate: '<span></span>',
  footerTemplate: '<div style="width:100%;font-size:7.5pt;color:#324e5e;padding:0 16mm;display:flex;justify-content:space-between;font-family:Arial"><span>atares Checkliste Exit-Vorbereitung</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
  margin: { top: '18mm', bottom: '20mm', left: '16mm', right: '16mm' },
});
await browser.close();
console.log('Wrote public/media/Checkliste_Exit-Vorbereitung.pdf');
