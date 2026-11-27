// Turns due-logic results into words: "312 mi or 18 days left", "Overdue by 120 mi",
// "about March 2027". Shared by the asset page, schedule list and garage cards.

import type { DueResult, DueState } from './due.ts';
import { formatMeter, UNIT_SHORT } from './format.ts';

export const STATE_LABELS: Record<DueState | 'done', string> = {
	ok: 'OK',
	due_soon: 'Due soon',
	overdue: 'Overdue',
	done: 'Done'
};

/** "18 days", "5 months", "2 years". Months are used past about two months. */
export function describeDays(days: number): string {
	const n = Math.abs(days);
	if (n < 60) return `${n} ${n === 1 ? 'day' : 'days'}`;
	if (n < 730) {
		const months = Math.round(n / 30.44);
		return `${months} months`;
	}
	const years = Math.round((n / 365.25) * 10) / 10;
	return `${years} years`;
}

function describeMeter(amount: number, unit: string, locale: string): string {
	return `${formatMeter(Math.abs(amount), locale)} ${UNIT_SHORT[unit] ?? unit}`;
}

/**
 * What is left, or how far past due: "312 mi or 18 days left", "Due today",
 * "120 mi over". For overdue items only the dimensions that are past due are named.
 */
export function describeRemaining(due: DueResult, unit: string | null, locale: string): string {
	if (due.state === 'done') return 'Done';
	const parts: string[] = [];
	const overdueParts: string[] = [];
	if (due.meter && unit) {
		const text = describeMeter(due.meter.remaining, unit, locale);
		if (due.meter.remaining <= 0) overdueParts.push(text);
		else parts.push(text);
	}
	if (due.time) {
		const days = due.time.daysRemaining;
		if (days < 0) overdueParts.push(describeDays(days));
		else if (days === 0) return 'Due today';
		else parts.push(describeDays(days));
	}
	if (overdueParts.length > 0) {
		const real = overdueParts.filter((p) => !p.startsWith('0 '));
		// The status word "Overdue" is shown next to this, so just say how far over.
		return real.length > 0 ? `${real.join(' and ')} over` : 'Due now';
	}
	return parts.length > 0 ? `${parts.join(' or ')} left` : '';
}

/** "about March 2027" for a meter-based estimate. */
export function describeEstimate(date: string | null, locale: string): string {
	if (!date) return '';
	const month = new Intl.DateTimeFormat(locale, {
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	}).format(new Date(`${date}T00:00:00Z`));
	return `about ${month}`;
}

/** "Every 5,000 mi or 6 months", "Once, by 2028-01-01". */
export function describeInterval(
	item: {
		oneOff: boolean;
		meterInterval: number | null;
		timeInterval: number | null;
		timeUnit: string;
		dueMeter: number | null;
		dueDate: string | null;
	},
	unit: string | null,
	locale: string,
	formatDate: (ymd: string) => string
): string {
	if (item.oneOff) {
		const parts: string[] = [];
		if (item.dueMeter != null && unit)
			parts.push(`at ${describeMeter(item.dueMeter, unit, locale)}`);
		if (item.dueDate) parts.push(`by ${formatDate(item.dueDate)}`);
		return `Once, ${parts.join(' or ')}`;
	}
	const parts: string[] = [];
	if (item.meterInterval && unit) parts.push(describeMeter(item.meterInterval, unit, locale));
	if (item.timeInterval) {
		const u = item.timeUnit === 'days' ? 'day' : 'month';
		parts.push(`${item.timeInterval} ${u}${item.timeInterval === 1 ? '' : 's'}`);
	}
	return `Every ${parts.join(' or ')}`;
}
