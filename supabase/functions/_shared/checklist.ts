// The Checkliste Exit-Vorbereitung PDF, served by the app. CHECKLIST_PDF_URL
// comes first if set; then the live domains. The old vercel.app address no
// longer serves the app (Dec. 2026), which left the confirmation without the PDF.
const PATH = '/media/Checkliste_Exit-Vorbereitung.pdf';
const HOSTS = ['https://exitregeln.de', 'https://www.exitregeln.de', 'https://exitiq-atares.vercel.app'];

export async function fetchChecklistPdf(): Promise<ArrayBuffer | null> {
  const override = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get('CHECKLIST_PDF_URL');
  const urls = [...(override ? [override] : []), ...HOSTS.map((h) => h + PATH)];
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (res.ok && (res.headers.get('content-type') ?? '').includes('pdf')) return await res.arrayBuffer();
      console.error('checklist:fetch', url, res.status);
    } catch (e) {
      console.error('checklist:fetch', url, String(e));
    }
  }
  return null;
}
