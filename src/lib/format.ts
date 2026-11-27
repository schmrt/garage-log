// Formats numbers, dates and money for display using the browser's Intl functions and
// the user's preferences. Pages pass in a locale the server chose, so server and browser agree.

export type DateFormatPref = 'auto' | 'iso' | 'mdy' | 'dmy';

/** "12,345" (or "12.345" in some locales). Meter values show no decimals above 100. */
export function formatMeter(value: number, locale: string): string {
	const digits = value >= 100 ? 0 : 1;
	return new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
}

/** A plain "YYYY-MM-DD" date in the user's chosen style. Never shifts by time zone. */
export function formatDate(
	ymd: string | null | undefined,
	pref: DateFormatPref,
	locale: string
): string {
	if (!ymd) return '';
	const [y, m, d] = ymd.split('-');
	if (pref === 'iso') return ymd;
	if (pref === 'mdy') return `${m}/${d}/${y}`;
	if (pref === 'dmy') return `${d}/${m}/${y}`;
	// "auto": the locale's medium style, e.g. "Nov 26, 2026". UTC on both sides keeps the day fixed.
	return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
		new Date(`${ymd}T00:00:00Z`)
	);
}

/** Whole cents to "$1,234.56" in the given currency. */
export function formatMoney(
	cents: number | null | undefined,
	currency: string,
	locale: string
): string {
	if (cents == null) return '';
	return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100);
}

/** Cents back to the plain "1234.56" shown in an edit box. */
export function centsToInput(cents: number | null | undefined): string {
	return cents == null ? '' : (cents / 100).toFixed(2);
}

export const UNIT_SHORT: Record<string, string> = { mi: 'mi', km: 'km', h: 'hrs' };
