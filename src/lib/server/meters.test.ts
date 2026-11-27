// Tests for meters and readings: current value, out-of-order warnings, and the
// rules for deleting meters. Also covers garage card ordering.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAsset, listGarage, moveInGarage, setAssetStatus, setGarageOrder } from './assets.ts';
import { addMeter, addReading, deleteMeter, listMeters, setPrimaryMeter } from './meters.ts';
import { insertUser, makeTestDb, type TestDb } from './test-helpers.ts';

let t: TestDb;
beforeEach(() => (t = makeTestDb()));
afterEach(() => t.cleanup());

function newCar(ownerId: string, name = 'Civic', miles = 1000) {
	return createAsset(
		t.db,
		ownerId,
		{ type: 'car', name, meterUnit: 'mi', meterValue: miles },
		'2026-11-01'
	);
}

describe('meters', () => {
	it('starts a new asset with a primary meter and its first reading', () => {
		const user = insertUser(t, 'u');
		const car = newCar(user.id);
		const [meter] = listMeters(t.db, car.id);
		expect(meter).toMatchObject({
			name: 'Odometer',
			unit: 'mi',
			isPrimary: true,
			currentValue: 1000
		});
	});

	it('uses the latest reading by date, not the latest entered', () => {
		const user = insertUser(t, 'u');
		const car = newCar(user.id);
		const meterId = listMeters(t.db, car.id)[0].id;
		addReading(t.db, meterId, { date: '2026-11-20', value: 1500 });
		// Back-dated entry typed in afterwards does not become current.
		addReading(t.db, meterId, { date: '2026-11-10', value: 1200 });
		expect(listMeters(t.db, car.id)[0].currentValue).toBe(1500);
	});

	it('warns, but still saves, readings that go backwards', () => {
		const user = insertUser(t, 'u');
		const car = newCar(user.id);
		const meterId = listMeters(t.db, car.id)[0].id;
		addReading(t.db, meterId, { date: '2026-11-20', value: 1500 });

		expect(addReading(t.db, meterId, { date: '2026-11-25', value: 1400 }).warning).toMatch(/lower/);
		expect(addReading(t.db, meterId, { date: '2026-11-15', value: 1600 }).warning).toMatch(
			/higher/
		);
		expect(addReading(t.db, meterId, { date: '2026-11-26', value: 1700 }).warning).toBeNull();
		expect(listMeters(t.db, car.id)[0].currentValue).toBe(1700);
	});

	it('keeps at least one meter and moves the primary flag when needed', () => {
		const user = insertUser(t, 'u');
		const bike = newCar(user.id, 'Bike', 0);
		const [odometer] = listMeters(t.db, bike.id);
		const hours = addMeter(t.db, bike.id, { name: 'Ride hours', unit: 'h' });
		expect(hours.isPrimary).toBe(false);

		setPrimaryMeter(t.db, bike.id, hours.id);
		expect(listMeters(t.db, bike.id)[0].name).toBe('Ride hours');

		deleteMeter(t.db, bike.id, hours.id);
		expect(listMeters(t.db, bike.id)).toMatchObject([{ id: odometer.id, isPrimary: true }]);
		expect(() => deleteMeter(t.db, bike.id, odometer.id)).toThrow(/at least one/);
	});
});

describe('garage order', () => {
	it('keeps the user’s own order, not urgency or name', () => {
		const user = insertUser(t, 'u');
		const a = newCar(user.id, 'A');
		const b = newCar(user.id, 'B');
		const c = newCar(user.id, 'C');
		const names = () => listGarage(t.db, user.id, { show: 'active' }).map((x) => x.asset.name);
		expect(names()).toEqual(['A', 'B', 'C']);

		setGarageOrder(t.db, user.id, [c.id, a.id, b.id]);
		expect(names()).toEqual(['C', 'A', 'B']);

		moveInGarage(t.db, user.id, [c.id, a.id, b.id], b.id, 'up');
		expect(names()).toEqual(['C', 'B', 'A']);
		// Moving the first card up does nothing.
		moveInGarage(t.db, user.id, [c.id, b.id, a.id], c.id, 'up');
		expect(names()).toEqual(['C', 'B', 'A']);
	});

	it('puts archived and sold assets behind the filter', () => {
		const user = insertUser(t, 'u');
		const a = newCar(user.id, 'A');
		const b = newCar(user.id, 'B');
		setAssetStatus(t.db, a.id, 'archived');
		setAssetStatus(t.db, b.id, 'sold');
		newCar(user.id, 'C');
		expect(listGarage(t.db, user.id, { show: 'active' }).map((x) => x.asset.name)).toEqual(['C']);
		expect(listGarage(t.db, user.id, { show: 'inactive' }).map((x) => x.asset.name)).toEqual([
			'A',
			'B'
		]);
	});
});
