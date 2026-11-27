// Arithmetic on plain calendar dates ("YYYY-MM-DD") with no time zones involved.
// Used by the due-date logic and pages; safe in both server and browser.

const DAY_MS = 24 * 60 * 60 * 1000;

function toUtc(ymd: string): number {
	const [y, m, d] = ymd.split('-').map(Number);
	return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(ymd: string, days: number): string {
	return fromUtc(toUtc(ymd) + days * DAY_MS);
}

/**
 * Adds calendar months, keeping the day where possible: 15 Jan + 1 month = 15 Feb.
 * A day that does not exist in the target month moves to its last day: 31 Jan + 1 = 28 Feb.
 */
export function addMonths(ymd: string, months: number): string {
	const [y, m, d] = ymd.split('-').map(Number);
	const target = new Date(Date.UTC(y, m - 1 + months, 1));
	const lastDay = new Date(
		Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
	).getUTCDate();
	target.setUTCDate(Math.min(d, lastDay));
	return fromUtc(target.getTime());
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
	return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}
