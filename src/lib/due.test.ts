// Table-driven tests for the due-date logic: the most important tests in the app.
// Each row is one situation; `rule()` fills in defaults so rows show only what matters.

import { describe, expect, it } from 'vitest';
import { addMonths } from './dates.ts';
import {
	compareUrgency,
	computeDue,
	dailyUsageRate,
	type Completion,
	type DueInput,
	type ScheduleRule,
	type Snooze
} from './due.ts';

function rule(overrides: Partial<ScheduleRule> = {}): ScheduleRule {
	return {
		meterInterval: null,
		timeInterval: null,
		timeUnit: 'months',
		oneOff: false,
		dueDate: null,
		dueMeter: null,
		leadMeter: null,
		leadDays: null,
		baselineDate: '2026-01-01',
		baselineMeter: 10_000,
		meterUnit: 'mi',
		...overrides
	};
}

function due(
	r: Partial<ScheduleRule>,
	opts: {
		today: string;
		current?: number | null;
		completions?: Completion[];
		snoozes?: Snooze[];
		rate?: number | null;
	}
) {
	const input: DueInput = {
		rule: rule(r),
		completions: opts.completions ?? [],
		snoozes: opts.snoozes ?? [],
		currentMeter: opts.current ?? null,
		dailyRate: opts.rate ?? null,
		today: opts.today
	};
	return computeDue(input);
}

const oil = { meterInterval: 5000, timeInterval: 6 } as const;

describe('mileage only', () => {
	it.each([
		// current miles, expected state, miles remaining
		[12_000, 'ok', 3000],
		[14_499, 'ok', 501],
		[14_500, 'due_soon', 500], // inside the 500 mi lead (10% of 5,000)
		[14_999, 'due_soon', 1],
		[15_000, 'overdue', 0], // at the due point counts as overdue
		[15_800, 'overdue', -800]
	] as const)('at %i mi it is %s with %i left', (current, state, remaining) => {
		const result = due({ meterInterval: 5000 }, { today: '2026-03-01', current });
		expect(result.state).toBe(state);
		expect(result.meter?.remaining).toBe(remaining);
		expect(result.meter?.dueAt).toBe(15_000);
		expect(result.time).toBeNull();
	});
});

describe('time only', () => {
	it.each([
		// today,        state,      days left
		['2026-05-01', 'ok', 75],
		['2026-06-12', 'ok', 33],
		['2026-06-26', 'ok', 19],
		['2026-06-27', 'due_soon', 18], // exactly at the 18-day lead
		['2026-07-01', 'due_soon', 14],
		['2026-07-15', 'overdue', 0],
		['2026-08-01', 'overdue', -17]
	] as const)('on %s it is %s with %i days left', (today, state, daysLeft) => {
		// Every 6 months from 15 Jan: due 15 Jul. Lead = 10% of 181 days = 18 days.
		const result = due({ timeInterval: 6, baselineDate: '2026-01-15' }, { today });
		expect(result.time?.dueDate).toBe('2026-07-15');
		expect(result.time?.lead).toBe(18);
		expect(result.time?.daysRemaining).toBe(daysLeft);
		expect(result.state).toBe(state);
		expect(result.meter).toBeNull();
	});

	it('supports intervals in days', () => {
		const result = due({ timeInterval: 90, timeUnit: 'days' }, { today: '2026-02-01' });
		expect(result.time?.dueDate).toBe('2026-04-01');
		expect(result.time?.lead).toBe(9);
	});

	it('caps the lead at 30 days for long intervals', () => {
		const result = due({ timeInterval: 36 }, { today: '2026-02-01' });
		expect(result.time?.lead).toBe(30);
	});
});

describe('mileage or time, whichever comes first', () => {
	it.each([
		// today, miles, state, why
		['2026-03-01', 11_000, 'ok', 'neither is close'],
		['2026-03-01', 14_700, 'due_soon', 'miles are close'],
		['2026-06-20', 11_000, 'due_soon', 'the date is close'],
		['2026-07-02', 11_000, 'overdue', 'the date has passed though miles are low'],
		['2026-03-01', 15_100, 'overdue', 'miles have passed though the date is far']
	] as const)('on %s at %i mi: %s (%s)', (today, current, state, why) => {
		const result = due(oil, { today, current });
		expect(result.state, why).toBe(state);
		expect(result.meter).not.toBeNull();
		expect(result.time).not.toBeNull();
	});

	it('reports progress through the interval', () => {
		const half = due(oil, { today: '2026-01-02', current: 12_500 });
		expect(half.progress).toBeCloseTo(0.5, 2);
	});
});

describe('never done / unknown', () => {
	it('counts from the day the item was created and the reading that day', () => {
		// The baseline is today's date and mileage when "never / unknown" is chosen.
		const result = due(
			{ ...oil, baselineDate: '2026-11-26', baselineMeter: 48_250 },
			{ today: '2026-11-26', current: 48_250 }
		);
		expect(result.state).toBe('ok');
		expect(result.meter?.dueAt).toBe(53_250);
		expect(result.time?.dueDate).toBe('2027-05-26');
		expect(result.lastDone.kind).toBe('baseline');
	});

	it('works when the meter has no readings yet', () => {
		const result = due({ meterInterval: 100, baselineMeter: null }, { today: '2026-02-01' });
		expect(result.state).toBe('ok');
		expect(result.meter?.remaining).toBe(100);
	});
});

describe('service history', () => {
	const service = (date: string, meterValue: number | null): Completion => ({
		date,
		meterValue,
		kind: 'service'
	});

	it('restarts the interval from the last service', () => {
		const result = due(oil, {
			today: '2026-04-01',
			current: 15_400,
			completions: [service('2026-03-15', 15_100)]
		});
		expect(result.state).toBe('ok');
		expect(result.meter?.dueAt).toBe(20_100);
		expect(result.time?.dueDate).toBe('2026-09-15');
		expect(result.lastDone).toEqual({ date: '2026-03-15', meterValue: 15_100, kind: 'service' });
	});

	it('uses the latest service by date, not the one entered last (back-dating)', () => {
		const result = due(oil, {
			today: '2026-04-01',
			current: 15_400,
			// Entered in this order: the recent one first, then an older one typed in from paperwork.
			completions: [service('2026-03-15', 15_100), service('2026-02-01', 12_000)]
		});
		expect(result.lastDone.date).toBe('2026-03-15');
	});

	it('ignores history older than the baseline', () => {
		const result = due(oil, {
			today: '2026-02-01',
			current: 10_500,
			completions: [service('2025-06-01', 4000)]
		});
		expect(result.lastDone.kind).toBe('baseline');
		expect(result.meter?.dueAt).toBe(15_000);
	});

	it('recalculates when history is edited or deleted', () => {
		const withService = due(oil, {
			today: '2026-08-01',
			current: 15_400,
			completions: [service('2026-07-20', 15_300)]
		});
		expect(withService.state).toBe('ok');
		// Same situation after the service record is deleted.
		const deleted = due(oil, { today: '2026-08-01', current: 15_400, completions: [] });
		expect(deleted.state).toBe('overdue');
		// And after its date is corrected to a much earlier one.
		const edited = due(oil, {
			today: '2026-08-01',
			current: 15_400,
			completions: [service('2026-01-20', 10_300)]
		});
		expect(edited.state).toBe('overdue');
	});

	it('picks the higher reading when two services share a date', () => {
		const result = due(oil, {
			today: '2026-04-01',
			current: 15_400,
			completions: [service('2026-03-15', 15_000), service('2026-03-15', 15_100)]
		});
		expect(result.meter?.dueAt).toBe(20_100);
	});
});

describe('skip', () => {
	it('restarts the interval without a service', () => {
		const result = due(oil, {
			today: '2026-07-20',
			current: 15_200,
			completions: [{ date: '2026-07-20', meterValue: 15_200, kind: 'skip' }]
		});
		expect(result.state).toBe('ok');
		expect(result.lastDone.kind).toBe('skip');
		expect(result.meter?.dueAt).toBe(20_200);
		expect(result.time?.dueDate).toBe('2027-01-20');
	});
});

describe('snooze', () => {
	it('pushes the due date back by days', () => {
		const result = due(
			{ timeInterval: 6, baselineDate: '2026-01-15' },
			{ today: '2026-07-20', snoozes: [{ date: '2026-07-16', days: 14, meter: null }] }
		);
		expect(result.time?.dueDate).toBe('2026-07-29');
		expect(result.state).toBe('due_soon');
	});

	it('pushes the due mileage back by distance', () => {
		const result = due(
			{ meterInterval: 5000 },
			{
				today: '2026-05-01',
				current: 15_100,
				snoozes: [{ date: '2026-04-30', days: null, meter: 1000 }]
			}
		);
		expect(result.meter?.dueAt).toBe(16_000);
		expect(result.state).toBe('ok');
	});

	it('stops counting once the work is done', () => {
		const result = due(
			{ timeInterval: 6, baselineDate: '2026-01-15' },
			{
				today: '2027-01-10',
				snoozes: [{ date: '2026-07-16', days: 60, meter: null }],
				completions: [{ date: '2026-08-01', meterValue: null, kind: 'service' }]
			}
		);
		// Due 6 months after the service, with no snooze added.
		expect(result.time?.dueDate).toBe('2027-02-01');
	});
});

describe('reminder lead', () => {
	it.each([
		// interval, unit, expected default lead
		[5000, 'mi', 500],
		[30_000, 'mi', 500], // 10% would be 3,000; capped
		[8000, 'km', 800],
		[20_000, 'km', 800],
		[50, 'h', 5],
		[500, 'h', 25],
		[100, 'mi', 10]
	] as const)('%i %s gets %i', (interval, unit, lead) => {
		const result = due(
			{ meterInterval: interval, meterUnit: unit, baselineMeter: 0 },
			{ today: '2026-01-02', current: 0 }
		);
		expect(result.meter?.lead).toBe(lead);
	});

	it('uses the item’s own lead when set', () => {
		const result = due(
			{ meterInterval: 5000, leadMeter: 1000, timeInterval: 6, leadDays: 45 },
			{ today: '2026-05-20', current: 14_100 }
		);
		expect(result.meter?.state).toBe('due_soon');
		expect(result.time?.state).toBe('due_soon');
	});
});

describe('one-off items', () => {
	it('is due by date and becomes done once serviced', () => {
		const r = { oneOff: true, dueDate: '2026-12-31', meterUnit: null };
		expect(due(r, { today: '2026-11-01' }).state).toBe('ok');
		expect(due(r, { today: '2026-12-10' }).state).toBe('due_soon');
		expect(due(r, { today: '2027-01-02' }).state).toBe('overdue');
		const done = due(r, {
			today: '2027-01-02',
			completions: [{ date: '2026-12-20', meterValue: null, kind: 'service' }]
		});
		expect(done.state).toBe('done');
	});

	it('can be due at a mileage', () => {
		const r = { oneOff: true, dueMeter: 12_000 };
		expect(due(r, { today: '2026-02-01', current: 11_000 }).state).toBe('ok');
		expect(due(r, { today: '2026-02-01', current: 11_600 }).state).toBe('due_soon');
		expect(due(r, { today: '2026-02-01', current: 12_000 }).state).toBe('overdue');
	});
});

describe('estimated date', () => {
	it('estimates when the mileage will be reached from recent use', () => {
		const result = due({ meterInterval: 5000 }, { today: '2026-03-01', current: 14_000, rate: 40 });
		// 1,000 mi left at 40 mi a day = 25 days.
		expect(result.meter?.estimatedDate).toBe('2026-03-26');
	});

	it('gives no estimate when overdue or the rate is unknown', () => {
		expect(
			due({ meterInterval: 5000 }, { today: '2026-03-01', current: 16_000, rate: 40 }).meter
				?.estimatedDate
		).toBeNull();
		expect(
			due({ meterInterval: 5000 }, { today: '2026-03-01', current: 14_000 }).meter?.estimatedDate
		).toBeNull();
	});
});

describe('dailyUsageRate', () => {
	it.each([
		['no readings', [], null],
		['one reading', [{ date: '2026-03-01', value: 100 }], null],
		[
			'steady use inside the window',
			[
				{ date: '2026-02-01', value: 1000 },
				{ date: '2026-03-03', value: 1300 }
			],
			10
		],
		[
			'starts from the last reading before the window',
			[
				{ date: '2025-01-01', value: 0 },
				{ date: '2025-11-01', value: 5000 },
				{ date: '2026-03-01', value: 6200 }
			],
			10
		],
		[
			'the meter has not moved',
			[
				{ date: '2026-02-01', value: 1000 },
				{ date: '2026-03-01', value: 1000 }
			],
			null
		]
	] as const)('%s', (_label, readings, expected) => {
		const rate = dailyUsageRate([...readings], '2026-03-03');
		if (expected === null) expect(rate).toBeNull();
		else expect(rate).toBeCloseTo(expected, 0);
	});
});

describe('compareUrgency', () => {
	it('puts overdue first, then due soon, then the rest by progress', () => {
		const a = due({ meterInterval: 5000 }, { today: '2026-03-01', current: 11_000 }); // ok, 20%
		const b = due({ meterInterval: 5000 }, { today: '2026-03-01', current: 16_000 }); // overdue
		const c = due({ meterInterval: 5000 }, { today: '2026-03-01', current: 14_800 }); // due soon
		const d = due({ meterInterval: 5000 }, { today: '2026-03-01', current: 13_000 }); // ok, 60%
		const sorted = [a, b, c, d].sort(compareUrgency);
		expect(sorted).toEqual([b, c, d, a]);
	});

	it('breaks ties by the soonest date, so a fresh schedule shows the next job first', () => {
		const fresh = { baselineDate: '2026-03-01' };
		const brakeFluid = due({ ...fresh, timeInterval: 36 }, { today: '2026-03-01' });
		const oil = due(
			{ ...fresh, meterInterval: 5000, timeInterval: 6 },
			{ today: '2026-03-01', current: 10_000 }
		);
		const wipers = due({ ...fresh, timeInterval: 12 }, { today: '2026-03-01' });
		expect([brakeFluid, wipers, oil].sort(compareUrgency)).toEqual([oil, wipers, brakeFluid]);
	});
});

describe('addMonths', () => {
	it.each([
		['2026-01-15', 1, '2026-02-15'],
		['2026-01-31', 1, '2026-02-28'],
		['2024-01-31', 1, '2024-02-29'],
		['2026-11-30', 3, '2027-02-28'],
		['2026-07-15', -6, '2026-01-15']
	] as const)('%s + %i months = %s', (start, months, expected) => {
		expect(addMonths(start, months)).toBe(expected);
	});
});
