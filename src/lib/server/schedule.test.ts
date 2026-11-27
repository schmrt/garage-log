// Tests for schedule items and service records working together through the database:
// a service resets the right items, history edits recalculate, skips, snoozes, starter offers.

import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAsset } from './assets.ts';
import { meterReadings } from './db/schema.ts';
import { addMeter, addReading, listMeters } from './meters.ts';
import {
	applyStarter,
	assetStatus,
	createScheduleItem,
	listScheduleWithDue,
	scheduleItemSchema,
	skipScheduleItem,
	snoozeScheduleItem,
	starterOffer
} from './schedule.ts';
import {
	createServiceRecord,
	deleteServiceRecord,
	parseServiceForm,
	updateServiceRecord,
	type ServiceInput
} from './service.ts';
import { insertUser, makeTestDb, type TestDb } from './test-helpers.ts';

let t: TestDb;
beforeEach(() => (t = makeTestDb()));
afterEach(() => t.cleanup());

const START = '2026-01-01';

/** A car at 10,000 mi on 1 Jan with an oil change every 5,000 mi or 6 months, counted from then. */
function carWithOil() {
	const user = insertUser(t, 'u');
	const car = createAsset(
		t.db,
		user.id,
		{ type: 'car', name: 'Civic', meterUnit: 'mi', meterValue: 10_000 },
		START
	);
	const odometer = listMeters(t.db, car.id)[0];
	const item = (name: string, extra: Record<string, string> = {}) =>
		createScheduleItem(
			t.db,
			car.id,
			scheduleItemSchema.parse({
				name,
				category: 'engine',
				meterId: odometer.id,
				meterInterval: '5000',
				timeInterval: '6',
				timeUnit: 'months',
				lastDone: 'unknown',
				notes: '',
				partsSpec: '',
				...extra
			}),
			START
		);
	const oil = item('Oil change');
	const rotation = item('Tire rotation');
	return { user, car, odometer, oil, rotation };
}

function service(
	date: string,
	lines: ServiceInput['lines'],
	readings: ServiceInput['readings'] = []
): ServiceInput {
	return {
		date,
		performedBy: 'self',
		shopName: '',
		notes: '',
		tags: '',
		costCents: null,
		readings,
		lines
	};
}

const stateOf = (assetId: string, today: string, name: string) =>
	listScheduleWithDue(t.db, assetId, today).find((x) => x.item.name === name)!.due;

describe('schedule items and service records', () => {
	it('counts a never-done item from the day it was added and that day’s reading', () => {
		const { car } = carWithOil();
		const due = stateOf(car.id, '2026-02-01', 'Oil change');
		expect(due.lastDone).toMatchObject({ date: START, meterValue: 10_000, kind: 'baseline' });
		expect(due.meter?.dueAt).toBe(15_000);
	});

	it('one service resets every item it lists, and only those', () => {
		const { car, odometer, oil, rotation } = carWithOil();
		addReading(t.db, odometer.id, { date: '2026-06-20', value: 15_200 });
		expect(stateOf(car.id, '2026-06-20', 'Oil change').state).toBe('overdue');

		const record = createServiceRecord(
			t.db,
			car.id,
			service(
				'2026-06-20',
				[{ scheduleItemId: oil.id, description: 'Oil change', type: 'service', parts: '' }],
				[{ meterId: odometer.id, value: 15_200 }]
			)
		);
		expect(record.warnings).toEqual([]);
		expect(stateOf(car.id, '2026-06-21', 'Oil change')).toMatchObject({
			state: 'ok',
			meter: { dueAt: 20_200 }
		});
		expect(stateOf(car.id, '2026-06-21', 'Tire rotation').state).toBe('overdue');

		// Adding the rotation to the same record resets it too.
		updateServiceRecord(
			t.db,
			car.id,
			record.record.id,
			service(
				'2026-06-20',
				[
					{ scheduleItemId: oil.id, description: 'Oil change', type: 'service', parts: '' },
					{ scheduleItemId: rotation.id, description: 'Tire rotation', type: 'service', parts: '' }
				],
				[{ meterId: odometer.id, value: 15_200 }]
			)
		);
		expect(stateOf(car.id, '2026-06-21', 'Tire rotation').state).toBe('ok');
	});

	it('recalculates when a service is back-dated, edited or deleted', () => {
		const { car, odometer, oil } = carWithOil();
		addReading(t.db, odometer.id, { date: '2026-08-01', value: 16_000 });
		const lines = [
			{ scheduleItemId: oil.id, description: 'Oil change', type: 'service' as const, parts: '' }
		];

		const { record } = createServiceRecord(
			t.db,
			car.id,
			service('2026-07-25', lines, [{ meterId: odometer.id, value: 15_900 }])
		);
		expect(stateOf(car.id, '2026-08-01', 'Oil change').state).toBe('ok');

		// Corrected to an earlier date and reading: overdue again.
		updateServiceRecord(
			t.db,
			car.id,
			record.id,
			service('2026-02-01', lines, [{ meterId: odometer.id, value: 10_500 }])
		);
		expect(stateOf(car.id, '2026-08-01', 'Oil change').state).toBe('overdue');

		deleteServiceRecord(t.db, t.dir, car.id, record.id);
		expect(stateOf(car.id, '2026-08-01', 'Oil change').lastDone.kind).toBe('baseline');
		// The record's reading went with it; the manual one stays.
		const left = t.db
			.select()
			.from(meterReadings)
			.where(eq(meterReadings.meterId, odometer.id))
			.all();
		expect(left.map((r) => r.value).sort()).toEqual([10_000, 16_000]);
	});

	it('uses the reading on or before the service date when the record has none', () => {
		const { car, odometer, oil } = carWithOil();
		addReading(t.db, odometer.id, { date: '2026-03-01', value: 12_000 });
		createServiceRecord(
			t.db,
			car.id,
			service('2026-03-05', [
				{ scheduleItemId: oil.id, description: 'Oil', type: 'service', parts: '' }
			])
		);
		expect(stateOf(car.id, '2026-03-06', 'Oil change').meter?.dueAt).toBe(17_000);
	});

	it('skip restarts the interval; snooze delays it', () => {
		const { car, odometer, oil, rotation } = carWithOil();
		addReading(t.db, odometer.id, { date: '2026-07-10', value: 14_000 });
		expect(stateOf(car.id, '2026-07-10', 'Oil change').state).toBe('overdue'); // by time

		skipScheduleItem(t.db, car.id, oil.id, '2026-07-10');
		expect(stateOf(car.id, '2026-07-10', 'Oil change')).toMatchObject({
			state: 'ok',
			meter: { dueAt: 19_000 }
		});

		expect(stateOf(car.id, '2026-07-10', 'Tire rotation').state).toBe('overdue'); // due 1 Jul
		snoozeScheduleItem(t.db, car.id, rotation.id, { days: 30, meter: null }, '2026-07-10');
		const snoozed = stateOf(car.id, '2026-07-10', 'Tire rotation');
		expect(snoozed.time?.dueDate).toBe('2026-07-31');
		// 21 days left is more than the 18-day lead.
		expect(snoozed.state).toBe('ok');
	});

	it('gives the garage the most urgent item', () => {
		const { car, odometer } = carWithOil();
		expect(assetStatus(t.db, car.id, '2026-02-01')?.state).toBe('ok');
		addReading(t.db, odometer.id, { date: '2026-02-10', value: 14_700 });
		expect(assetStatus(t.db, car.id, '2026-02-10')).toMatchObject({ state: 'due_soon' });
	});
});

describe('schedule item form', () => {
	const base = { name: 'X', category: 'other', notes: '', partsSpec: '' };

	it('needs at least one interval for recurring items, and a meter for distance', () => {
		expect(scheduleItemSchema.safeParse({ ...base }).success).toBe(false);
		expect(scheduleItemSchema.safeParse({ ...base, meterInterval: '500' }).success).toBe(false);
		expect(scheduleItemSchema.safeParse({ ...base, timeInterval: '12' }).success).toBe(true);
	});

	it('needs a due point for one-off items', () => {
		expect(scheduleItemSchema.safeParse({ ...base, oneOff: 'on' }).success).toBe(false);
		expect(
			scheduleItemSchema.safeParse({ ...base, oneOff: 'on', dueDate: '2028-01-01' }).success
		).toBe(true);
	});

	it('rejects a meter from another asset', () => {
		const { odometer } = carWithOil();
		const other = createAsset(
			t.db,
			insertUser(t, 'v').id,
			{ type: 'car', name: 'Other', meterUnit: 'mi', meterValue: 1 },
			START
		);
		expect(() =>
			createScheduleItem(
				t.db,
				other.id,
				scheduleItemSchema.parse({ ...base, meterId: odometer.id, meterInterval: '100' }),
				START
			)
		).toThrow(/meter/i);
	});
});

describe('service form', () => {
	const form = (entries: [string, string][]) => {
		const fd = new FormData();
		for (const [k, v] of entries) fd.append(k, v);
		return fd;
	};
	const meters = [{ id: 'm1' }];
	const items = [{ id: 'i1', name: 'Oil change' }];

	it('reads ticked items, other work and readings', () => {
		const result = parseServiceForm(
			form([
				['date', '2026-03-01'],
				['performedBy', 'shop'],
				['shopName', 'Corner Garage'],
				['notes', ''],
				['done', 'i1'],
				['parts_i1', '5 qt 0W-20'],
				['type_i1', 'service'],
				['otherDescription', 'Replaced headlight bulb'],
				['otherType', 'repair'],
				['otherParts', 'H11'],
				['otherDescription', ''],
				['otherType', 'service'],
				['otherParts', ''],
				['reading_m1', '12,345']
			]),
			meters,
			items,
			'2026-03-02'
		);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.data.lines).toEqual([
			{ scheduleItemId: 'i1', description: 'Oil change', type: 'service', parts: '5 qt 0W-20' },
			{ scheduleItemId: null, description: 'Replaced headlight bulb', type: 'repair', parts: 'H11' }
		]);
		expect(result.data.readings).toEqual([{ meterId: 'm1', value: 12_345 }]);
	});

	it('ignores items and meters from other assets, and needs some work listed', () => {
		const result = parseServiceForm(
			form([
				['date', '2026-03-01'],
				['done', 'someone-elses-item'],
				['reading_other-meter', '5']
			]),
			meters,
			items,
			'2026-03-02'
		);
		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.errors.lines).toBeDefined();
	});

	it('rejects future dates', () => {
		const result = parseServiceForm(
			form([
				['date', '2027-01-01'],
				['otherDescription', 'x']
			]),
			meters,
			items,
			'2026-03-02'
		);
		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.errors.date).toMatch(/future/);
	});
});

describe('starter schedules', () => {
	it('offers the car list in miles, converting to km for a km odometer', () => {
		const user = insertUser(t, 'u');
		const car = createAsset(
			t.db,
			user.id,
			{ type: 'car', name: 'Golf', meterUnit: 'km', meterValue: 0 },
			START
		);
		const offer = starterOffer('car', listMeters(t.db, car.id));
		expect(offer).toHaveLength(11);
		expect(offer.find((r) => r.name === 'Engine oil and filter')).toMatchObject({
			meterInterval: 8000,
			meterUnit: 'km',
			timeMonths: 6
		});
		expect(offer.find((r) => r.name === 'Brake fluid')).toMatchObject({
			meterInterval: null,
			timeMonths: 36
		});
	});

	it('adds a ride-hours meter when a kept bike item needs one', () => {
		const user = insertUser(t, 'u');
		const bike = createAsset(
			t.db,
			user.id,
			{ type: 'bicycle', name: 'Stumpy', meterUnit: 'mi', meterValue: 1830 },
			START
		);
		const offer = starterOffer('bicycle', listMeters(t.db, bike.id));
		const fork = offer.find((r) => r.name === 'Fork lower-leg service')!;
		expect(fork).toMatchObject({ meterInterval: 50, meterUnit: 'h', needsHoursMeter: true });

		const kept = offer.filter((r) => ['Chain lube', 'Fork lower-leg service'].includes(r.name));
		expect(applyStarter(t.db, bike.id, 'bicycle', kept, { hoursMeterStart: 12 }, START)).toBe(2);
		const meters = listMeters(t.db, bike.id);
		expect(meters.map((m) => [m.name, m.unit, m.currentValue])).toEqual([
			['Odometer', 'mi', 1830],
			['Ride hours', 'h', 12]
		]);
		const items = listScheduleWithDue(t.db, bike.id, START);
		expect(items.find((x) => x.item.name === 'Fork lower-leg service')!.due.meter?.dueAt).toBe(62);
		expect(items.find((x) => x.item.name === 'Chain lube')!.due.meter?.dueAt).toBe(1930);
	});

	it('offers nothing for types without a template', () => {
		expect(starterOffer('trailer', [])).toEqual([]);
	});

	it('uses an existing hours meter instead of adding one', () => {
		const user = insertUser(t, 'u');
		const bike = createAsset(
			t.db,
			user.id,
			{ type: 'bicycle', name: 'B', meterUnit: 'mi', meterValue: 0 },
			START
		);
		addMeter(t.db, bike.id, { name: 'Hours', unit: 'h' });
		expect(starterOffer('bicycle', listMeters(t.db, bike.id)).some((r) => r.needsHoursMeter)).toBe(
			false
		);
	});
});
