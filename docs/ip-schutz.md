# Schutz von Fragen, Gewichten und Maßnahmen (Florian, Dez. 2026, Punkt 1)

Stand heute rechnet die App im Browser. Damit sind Gewichte, Bewertungsregeln,
Gesamteinschätzung und der Maßnahmenkatalog im ausgelieferten Programmcode lesbar.

Vorbereitet (noch nicht aktiv):

- Edge Function `evaluate` (`supabase/functions/evaluate`): rechnet Werte,
  Gesamteinschätzung, Aufgaben und Maßnahmen auf dem Server und gibt nur das
  Ergebnis zurück, keine Gewichte und keine Fragendefinitionen.
  Bauen: `npm run build:evaluate-function`, dann als Funktion `evaluate` bereitstellen.

Umstellung, sobald die Fragen final sind (etwa 1 bis 2 Tage):

1. Funktion `evaluate` bereitstellen.
2. In der App Ergebnis, Zwischenergebnis und Wertekarten aus `evaluate` laden statt lokal zu rechnen.
3. Aus dem App-Paket entfernen: `PROFILE_WEIGHTS`, lokale Gewichte, `scoring.ts`, `plan.ts`,
   `masterscore.ts`, `measures*.ts`. In der App bleiben nur Fragetexte, Antworten und die Steuerung,
   welche Frage gezeigt wird.
4. Excel-Export und PDF aus dem Server-Ergebnis erzeugen.

Nicht schützbar: die Fragen und Antworttexte selbst, weil Nutzer sie lesen müssen.
