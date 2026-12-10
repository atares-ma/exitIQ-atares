// Holiday notice (Esma, 10.12.2026): between Christmas and New Year's Eve the
// full reports are delivered in the week of 4 January, because they are made by
// people, not by AI. Dates are calendar days in Europe/Berlin, both inclusive.
export const HOLIDAY = { from: '2026-12-24', to: '2026-12-31', deliveryWeek: '4. Januar 2027' };

function berlinDay(d: Date): string {
  // en-CA gives YYYY-MM-DD.
  return d.toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
}

export function isHolidayPeriod(now: Date = new Date()): boolean {
  const day = berlinDay(now);
  return day >= HOLIDAY.from && day <= HOLIDAY.to;
}

/** When the individual report arrives, as the end of a sentence ("Sie erhalten sie …"). */
export function deliveryPhrase(now: Date = new Date()): string {
  return isHolidayPeriod(now) ? `in der Woche ab dem ${HOLIDAY.deliveryWeek}` : 'in der Regel innerhalb von zwei Werktagen';
}

/** Extra sentence during the holidays. */
export const HOLIDAY_NOTE = `Zwischen Weihnachten und Neujahr erhalten Sie Ihre individuelle Auswertung in der Woche ab dem ${HOLIDAY.deliveryWeek}. Denn wir erstellen sie nicht mit künstlicher, sondern mit menschlicher Intelligenz: Erfahrene M&A-Berater von atares lesen Ihre Antworten und ordnen sie persönlich ein.`;
