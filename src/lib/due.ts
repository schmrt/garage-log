// Decides when maintenance is due and whether it is OK, due soon or overdue.
// Pure: no database, no clock. The garage, the asset page and reminders all call `computeDue`.

import { addDays, addMonths, daysBetween } from './dates.ts';

export type DueState = 'ok' | 'due_soon' | 'overdue';
export type MeterUnit = 'mi' | 'km' | 'h';

export type ScheduleRule = {
	/** Recurring: every N meter units (in the meter's own unit). */
	meterInterval: number | null;
	/** Recurring: every N days or months. */
	timeInterval: number | null;
	timeUnit: 'days' | 'months';
	/** One-off: a single due point, by date and/or meter value. */
	oneOff: boolean;
	dueDate: string | null;
	dueMeter: number | null;
	/** Reminder lead overrides; null means the default. */
	leadMeter: number | null;
	leadDays: number | null;
	/** Where counting starts if nothing has been done since the item was created. */
	baselineDate: string;
	baselineMeter: number | null;
	/** Unit of the meter the item is measured on, or null for time-only items. */
	meterUnit: MeterUnit | null;
};

/** A day the work was done (from a service record), or a skip that restarts the interval. */
export type Completion = { date: string; meterValue: number | null; kind: 'service' | 'skip' };
/** A snooze delays the current occurrence by days and/or meter units. */
export type Snooze = { date: string; days: number | null; meter: number | null };

export type DueInput = {
	rule: ScheduleRule;
	completions: Completion[];
	snoozes: Snooze[];
	/** The meter's current value (latest reading), or null if it has none. */
	currentMeter: number | null;
	/** Average meter units per day, for estimating a date; see `dailyUsageRate`. */
	dailyRate: number | null;
	today: string;
};

export type MeterDue = {
	dueAt: number;
	/** Units left; negative when overdue. */
	remaining: number;
	lead: number;
	state: DueState;
	/** Rough date the meter will reach `dueAt`, from recent use. Null when overdue or unknown. */
	estimatedDate: string | null;
};

export type TimeDue = {
	dueDate: string;
	/** Days left; negative when overdue. */
	daysRemaining: number;
	lead: number;
	state: DueState;
};

export type DueResult = {
	/** "done" only for a one-off item that has been completed or skipped. */
	state: DueState | 'done';
	/** The point counting restarted from: the baseline, the last service, or the last skip. */
	lastDone: { date: string; meterValue: number | null; kind: 'baseline' | 'service' | 'skip' };
	meter: MeterDue | null;
	time: TimeDue | null;
	/** How far through the interval, 0 = just done, 1 = due; above 1 when overdue. */
	progress: number;
};

/** Caps on the default reminder lead (10% of the interval). Hours are not in the spec; see DECISIONS.md. */
export const LEAD_CAP: Record<MeterUnit, number> = { mi: 500, km: 800, h: 25 };
export const LEAD_CAP_DAYS = 30;

const STATE_RANK: Record<DueResult['state'], number> = { overdue: 3, due_soon: 2, ok: 1, done: 0 };

export function worstState(a: DueState, b: DueState): DueState {
	return STATE_RANK[a] >= STATE_RANK[b] ? a : b;
}

function stateFor(remaining: number, lead: number): DueState {
	if (remaining <= 0) return 'overdue';
	if (remaining <= lead) return 'due_soon';
	return 'ok';
}

/** Default lead: 10% of the interval, capped (500 mi, 800 km, 25 h, 30 days). */
export function defaultMeterLead(interval: number, unit: MeterUnit): number {
	return Math.min(interval * 0.1, LEAD_CAP[unit]);
}
export function defaultDaysLead(intervalDays: number): number {
	return Math.min(Math.max(1, Math.round(intervalDays * 0.1)), LEAD_CAP_DAYS);
}

/** The latest of the baseline, services and skips. On the same date a higher meter value wins. */
function findLastDone(rule: ScheduleRule, completions: Completion[]): DueResult['lastDone'] {
	let last: DueResult['lastDone'] = {
		date: rule.baselineDate,
		meterValue: rule.baselineMeter,
		kind: 'baseline'
	};
	for (const c of completions) {
		const later = c.date > last.date;
		const sameDayFurther = c.date === last.date && (c.meterValue ?? -1) >= (last.meterValue ?? -1);
		if (later || sameDayFurther) last = { date: c.date, meterValue: c.meterValue, kind: c.kind };
	}
	return last;
}

export function computeDue(input: DueInput): DueResult {
	const { rule, today } = input;
	const lastDone = findLastDone(rule, input.completions);

	// Snoozes only count if made since the last time the work was done (or skipped).
	const activeSnoozes = input.snoozes.filter((s) => s.date >= lastDone.date);
	const snoozeDays = activeSnoozes.reduce((sum, s) => sum + (s.days ?? 0), 0);
	const snoozeMeter = activeSnoozes.reduce((sum, s) => sum + (s.meter ?? 0), 0);

	if (rule.oneOff) return computeOneOff(input, lastDone, snoozeDays, snoozeMeter);

	// ---- Meter dimension
	let meter: MeterDue | null = null;
	let meterProgress = 0;
	if (rule.meterInterval && rule.meterInterval > 0 && rule.meterUnit) {
		const start = lastDone.meterValue ?? rule.baselineMeter ?? input.currentMeter ?? 0;
		const span = rule.meterInterval + snoozeMeter;
		const dueAt = start + span;
		const current = input.currentMeter ?? start;
		const remaining = dueAt - current;
		const lead = rule.leadMeter ?? defaultMeterLead(rule.meterInterval, rule.meterUnit);
		meter = {
			dueAt,
			remaining,
			lead,
			state: stateFor(remaining, lead),
			estimatedDate: estimateDate(remaining, input.dailyRate, today)
		};
		meterProgress = 1 - remaining / span;
	}

	// ---- Time dimension
	let time: TimeDue | null = null;
	let timeProgress = 0;
	if (rule.timeInterval && rule.timeInterval > 0) {
		const plain =
			rule.timeUnit === 'months'
				? addMonths(lastDone.date, rule.timeInterval)
				: addDays(lastDone.date, rule.timeInterval);
		const dueDate = addDays(plain, snoozeDays);
		const daysRemaining = daysBetween(today, dueDate);
		const span = Math.max(1, daysBetween(lastDone.date, dueDate));
		const lead = rule.leadDays ?? defaultDaysLead(daysBetween(lastDone.date, plain));
		time = { dueDate, daysRemaining, lead, state: stateFor(daysRemaining, lead) };
		timeProgress = 1 - daysRemaining / span;
	}

	return finish(lastDone, meter, time, Math.max(meterProgress, timeProgress));
}

function computeOneOff(
	input: DueInput,
	lastDone: DueResult['lastDone'],
	snoozeDays: number,
	snoozeMeter: number
): DueResult {
	const { rule, today } = input;
	// Any service or skip after the item was created finishes it for good.
	if (lastDone.kind !== 'baseline') {
		return { state: 'done', lastDone, meter: null, time: null, progress: 0 };
	}
	let meter: MeterDue | null = null;
	let meterProgress = 0;
	if (rule.dueMeter != null && rule.meterUnit) {
		const dueAt = rule.dueMeter + snoozeMeter;
		const start = rule.baselineMeter ?? 0;
		const current = input.currentMeter ?? start;
		const remaining = dueAt - current;
		const lead = rule.leadMeter ?? LEAD_CAP[rule.meterUnit];
		meter = {
			dueAt,
			remaining,
			lead,
			state: stateFor(remaining, lead),
			estimatedDate: estimateDate(remaining, input.dailyRate, today)
		};
		meterProgress = dueAt > start ? 1 - remaining / (dueAt - start) : 1;
	}
	let time: TimeDue | null = null;
	let timeProgress = 0;
	if (rule.dueDate) {
		const dueDate = addDays(rule.dueDate, snoozeDays);
		const daysRemaining = daysBetween(today, dueDate);
		const lead = rule.leadDays ?? LEAD_CAP_DAYS;
		time = { dueDate, daysRemaining, lead, state: stateFor(daysRemaining, lead) };
		const span = daysBetween(rule.baselineDate, dueDate);
		timeProgress = span > 0 ? 1 - daysRemaining / span : 1;
	}
	return finish(lastDone, meter, time, Math.max(meterProgress, timeProgress));
}

function finish(
	lastDone: DueResult['lastDone'],
	meter: MeterDue | null,
	time: TimeDue | null,
	progress: number
): DueResult {
	let state: DueState = 'ok';
	if (meter) state = worstState(state, meter.state);
	if (time) state = worstState(state, time.state);
	return { state, lastDone, meter, time, progress: Math.max(0, progress) };
}

function estimateDate(remaining: number, dailyRate: number | null, today: string): string | null {
	if (remaining <= 0 || !dailyRate || dailyRate <= 0) return null;
	const days = Math.ceil(remaining / dailyRate);
	// Beyond ten years the estimate means nothing.
	return days > 3650 ? null : addDays(today, days);
}

/**
 * Average meter units per day over the last `windowDays` of readings. The reading just
 * before the window is used as the starting point so a quiet spell still counts.
 * Null when there is not enough history or the meter has not moved.
 */
export function dailyUsageRate(
	readings: { date: string; value: number }[],
	today: string,
	windowDays = 90
): number | null {
	const sorted = [...readings]
		.filter((r) => r.date <= today)
		.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.value - b.value));
	if (sorted.length < 2) return null;
	const latest = sorted[sorted.length - 1];
	const windowStart = addDays(today, -windowDays);
	let start = sorted[0];
	for (const r of sorted) {
		if (r.date <= windowStart) start = r;
	}
	const days = daysBetween(start.date, latest.date);
	const used = latest.value - start.value;
	if (days <= 0 || used <= 0) return null;
	return used / days;
}

/** The earliest date this is expected to be due: its due date or its mileage estimate. */
function expectedDate(r: DueResult): string | null {
	const dates = [r.time?.dueDate, r.meter?.estimatedDate].filter((d): d is string => Boolean(d));
	return dates.length > 0 ? dates.sort()[0] : null;
}

/**
 * Sorts results most urgent first: overdue, then due soon, then OK; within each, by how far
 * through the interval they are; ties (e.g. a freshly set-up schedule) by the soonest date.
 */
export function compareUrgency(a: DueResult, b: DueResult): number {
	const byState = STATE_RANK[b.state] - STATE_RANK[a.state];
	if (byState !== 0) return byState;
	const byProgress = b.progress - a.progress;
	if (Math.abs(byProgress) > 0.005) return byProgress;
	const da = expectedDate(a);
	const db = expectedDate(b);
	if (da && db) return da < db ? -1 : da > db ? 1 : 0;
	return da ? -1 : db ? 1 : 0;
}
