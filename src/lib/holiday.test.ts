import { describe, expect, it } from 'vitest';
import { deliveryPhrase, isHolidayPeriod } from './holiday';
import { userEmailHtml, userEmailText } from './reportEmail';

const form = { name: 'Max', email: 'x@y.de', company: null, phone: null, note: null, techspheres: false };

describe('Holiday notice 24.12.2026–03.01.2027 (Berlin time)', () => {
  it('starts on 24.12. at midnight Berlin time and ends after 03.01.', () => {
    expect(isHolidayPeriod(new Date('2026-12-23T22:59:00Z'))).toBe(false); // 23.12. 23:59 Berlin
    expect(isHolidayPeriod(new Date('2026-12-23T23:00:00Z'))).toBe(true); // 24.12. 00:00 Berlin
    expect(isHolidayPeriod(new Date('2026-12-31T22:59:00Z'))).toBe(true); // 31.12. 23:59 Berlin
    expect(isHolidayPeriod(new Date('2026-12-31T23:00:00Z'))).toBe(true); // 01.01. 00:00 Berlin
    expect(isHolidayPeriod(new Date('2027-01-03T22:59:00Z'))).toBe(true); // 03.01. 23:59 Berlin
    expect(isHolidayPeriod(new Date('2027-01-03T23:00:00Z'))).toBe(false); // 04.01. 00:00 Berlin
  });
  it('changes the confirmation email only inside the period', () => {
    const xmas = new Date('2026-12-28T10:00:00Z');
    const html = userEmailHtml(form, xmas);
    expect(html).toContain('in der Woche ab dem 4. Januar 2027');
    expect(html).toContain('nicht mit künstlicher, sondern mit menschlicher Intelligenz');
    expect(html).not.toContain('zwei Werktagen');
    expect(userEmailText(form, xmas)).toContain('4. Januar 2027');
    const normal = userEmailHtml(form, new Date('2026-12-15T10:00:00Z'));
    expect(normal).toContain('zwei Werktagen');
    expect(normal).not.toContain('4. Januar');
    expect(deliveryPhrase(new Date('2027-01-02T10:00:00Z'))).toContain('4. Januar 2027');
    expect(deliveryPhrase(new Date('2027-01-04T10:00:00Z'))).toContain('zwei Werktagen');
  });
});
