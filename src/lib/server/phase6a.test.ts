// Tests for the Phase 6a extras: fuel log and economy, recurring expenses, saved templates
// and the generic webhook channel. The API has its own file (api/api.test.ts).

import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { economyByFillUp, type FillUp } from '../fuel.ts';
import { createAsset, setAssetStatus } from './assets.ts';
import { assets, expenses, meterReadings } from './db/schema.ts';
import { deleteExpense } from './expenses.ts';
import { createFuelEntry, deleteFuelEntry, fuelSchema, listFuel, updateFuelEntry } from './fuel.ts';
import { listMeters } from './meters.ts';
import { webhookPayload, WebhookChannel, isWebhookUrl, maskWebhook } from './notify/channels.ts';
import { channelSchema } from './notify/settings.ts';
import {
	createRule,
	datesBetween,
	deleteRule,
	generateDueExpenses,
	nextDate,
	occurrence,
	ruleSchema
} from './recurring.ts';
import { applyStarter, createScheduleItem, scheduleItemSchema, starterOffer } from './schedule.ts';
import { saveTemplate, listTemplates, templateItemsFromAsset } from './templates.ts';
import { insertUser, makeTestDb, type TestDb } from './test-helpers.ts';

let t: TestDb;
beforeEach(() => {
	t = makeTestDb();
});
afterEach(() => t.cleanup());

let userCount = 0;
function car(unit: 'mi' | 'km' = 'mi') {
	const owner = insertUser(t, `owner${++userCount}`);
	const asset = createAsset(
		t.db,
		owner.id,
		{ type: 'car', name: 'Civic', meterUnit: unit, meterValue: 10_000 },
		'2026-01-01'
	);
	return { owner, asset, meter: listMeters(t.db, asset.id)[0] };
}

const fill = (over: Record<string, string>) =>
	fuelSchema.parse({
		date: '2026-02-01',
		odometer: '10000',
		volume: '10',
		volumeUnit: 'gal_us',
		totalCents: '35',
		fullTank: 'on',
		vendor: '',
		note: '',
		...over
	});

// ---------------------------------------------------------------- Economy (pure)

describe('fuel economy', () => {
	const f = (
		id: string,
		odometer: number,
		volume: number,
		extra: Partial<FillUp> = {}
	): FillUp => ({
		id,
		date: '2026-01-01',
		odometer,
		volume,
		volumeUnit: 'gal_us',
		fullTank: true,
		missedPrevious: false,
		...extra
	});

	it('measures between full tanks, adding partial fills in between', () => {
		const { rows, average } = economyByFillUp(
			[f('a', 1000, 10), f('b', 1150, 5, { fullTank: false }), f('c', 1300, 5)],
			'mi',
			'mpg_us'
		);
		expect(rows.get('a')!.economy).toBeNull(); // the first full tank has nothing before it
		expect(rows.get('b')!.economy).toBeNull(); // partial
		expect(rows.get('c')!.economy).toBeCloseTo(300 / 10); // 300 mi on 5 + 5 gal
		expect(average).toBeCloseTo(30);
	});

	it('does not bridge a missed fill-up', () => {
		const { rows, average } = economyByFillUp(
			[f('a', 1000, 10), f('b', 1300, 10, { missedPrevious: true }), f('c', 1600, 10)],
			'mi',
			'mpg_us'
		);
		expect(rows.get('b')!.economy).toBeNull();
		expect(rows.get('c')!.economy).toBeCloseTo(30);
		expect(average).toBeCloseTo(30);
	});

	it('converts for display only: km and litres to L/100 km', () => {
		const { rows } = economyByFillUp(
			[f('a', 5000, 40, { volumeUnit: 'l' }), f('b', 5500, 40, { volumeUnit: 'l' })],
			'km',
			'l_100km'
		);
		expect(rows.get('b')!.economy).toBeCloseTo(8); // 40 L over 500 km
	});

	it('works whatever order the fill-ups come in', () => {
		const { rows } = economyByFillUp([f('c', 1300, 10), f('a', 1000, 10)], 'mi', 'mpg_us');
		expect(rows.get('c')!.economy).toBeCloseTo(30);
	});
});

// ---------------------------------------------------------------- Fuel log

describe('fuel log', () => {
	it('a fill-up adds one reading and one fuel expense, stored once', () => {
		const { asset, meter } = car();
		const { entry } = createFuelEntry(t.db, asset.id, 'USD', fill({ meterId: meter.id }));
		const readings = t.db
			.select()
			.from(meterReadings)
			.where(eq(meterReadings.fuelEntryId, entry.id))
			.all();
		expect(readings).toHaveLength(1);
		expect(readings[0]).toMatchObject({ value: 10_000, source: 'fuel' });
		const cost = t.db.select().from(expenses).where(eq(expenses.fuelEntryId, entry.id)).all();
		expect(cost).toHaveLength(1);
		expect(cost[0]).toMatchObject({ category: 'Fuel', amountCents: 3500 });
	});

	it('editing follows through, and deleting removes the reading and expense', () => {
		const { asset, meter } = car();
		const { entry } = createFuelEntry(t.db, asset.id, 'USD', fill({ meterId: meter.id }));
		updateFuelEntry(
			t.db,
			asset.id,
			entry.id,
			'USD',
			fill({ meterId: meter.id, odometer: '10100', totalCents: '' })
		);
		expect(
			t.db.select().from(meterReadings).where(eq(meterReadings.fuelEntryId, entry.id)).get()?.value
		).toBe(10_100);
		// No price now, so no expense.
		expect(
			t.db.select().from(expenses).where(eq(expenses.fuelEntryId, entry.id)).all()
		).toHaveLength(0);
		deleteFuelEntry(t.db, t.dir, asset.id, entry.id);
		expect(
			t.db.select().from(meterReadings).where(eq(meterReadings.fuelEntryId, entry.id)).all()
		).toHaveLength(0);
	});

	it('lists economy in the asked unit', () => {
		const { asset, meter } = car();
		createFuelEntry(t.db, asset.id, 'USD', fill({ meterId: meter.id }));
		createFuelEntry(
			t.db,
			asset.id,
			'USD',
			fill({ meterId: meter.id, date: '2026-02-10', odometer: '10300' })
		);
		const { rows, average } = listFuel(t.db, asset.id, 'mpg_us');
		expect(rows[0].economy).toBeCloseTo(30);
		expect(rows[0].amountCents).toBe(3500);
		expect(average).toBeCloseTo(30);
	});

	it('refuses another asset’s meter', () => {
		const { asset } = car();
		const other = car();
		expect(() => createFuelEntry(t.db, asset.id, 'USD', fill({ meterId: other.meter.id }))).toThrow(
			'Pick a meter'
		);
	});

	it('deleting the expense keeps the fill-up', () => {
		const { asset, meter } = car();
		const { entry } = createFuelEntry(t.db, asset.id, 'USD', fill({ meterId: meter.id }));
		const cost = t.db.select().from(expenses).where(eq(expenses.fuelEntryId, entry.id)).get()!;
		deleteExpense(t.db, t.dir, asset.id, cost.id);
		expect(listFuel(t.db, asset.id, 'mpg_us').rows[0].amountCents).toBeNull();
	});
});

// ---------------------------------------------------------------- Recurring expenses

describe('recurring expenses', () => {
	it('keeps the day of the month, moving back when a month is shorter', () => {
		expect([0, 1, 2, 3].map((n) => occurrence('2026-01-31', 'monthly', n))).toEqual([
			'2026-01-31',
			'2026-02-28',
			'2026-03-31',
			'2026-04-30'
		]);
		expect(occurrence('2024-02-29', 'yearly', 1)).toBe('2025-02-28');
		expect(occurrence('2026-11-15', 'quarterly', 1)).toBe('2027-02-15');
		expect(occurrence('2026-12-29', 'weekly', 1)).toBe('2027-01-05');
	});

	it('lists dates after the last generated, up to today and the end date', () => {
		const rule = { startDate: '2026-01-15', frequency: 'monthly' as const, endDate: '2026-04-01' };
		expect(datesBetween(rule, null, '2026-06-01')).toEqual([
			'2026-01-15',
			'2026-02-15',
			'2026-03-15'
		]);
		expect(datesBetween(rule, '2026-02-20', '2026-06-01')).toEqual(['2026-03-15']);
	});

	const insurance = (start: string) =>
		ruleSchema.parse({
			category: 'Insurance',
			amountCents: '92.10',
			vendor: 'Acme',
			note: '',
			frequency: 'monthly',
			startDate: start
		});

	it('backfills from a past start, then adds each date once', () => {
		const { owner, asset } = car();
		const { rule, created } = createRule(
			t.db,
			asset.id,
			owner.id,
			'USD',
			insurance('2026-01-15'),
			'2026-03-20'
		);
		expect(created).toBe(3);
		// Running again the same day, or a day later, adds nothing new.
		expect(generateDueExpenses(t.db, '2026-03-20')).toBe(0);
		expect(generateDueExpenses(t.db, '2026-04-14')).toBe(0);
		expect(generateDueExpenses(t.db, '2026-04-15')).toBe(1);
		const rows = t.db.select().from(expenses).where(eq(expenses.expenseRuleId, rule.id)).all();
		expect(rows.map((r) => r.date).sort()).toEqual([
			'2026-01-15',
			'2026-02-15',
			'2026-03-15',
			'2026-04-15'
		]);
		expect(rows[0].amountCents).toBe(9210);
	});

	it('does not recreate an entry the user deleted', () => {
		const { owner, asset } = car();
		const { rule } = createRule(
			t.db,
			asset.id,
			owner.id,
			'USD',
			insurance('2026-01-15'),
			'2026-02-20'
		);
		const first = t.db.select().from(expenses).where(eq(expenses.expenseRuleId, rule.id)).all()[0];
		deleteExpense(t.db, t.dir, asset.id, first.id);
		expect(generateDueExpenses(t.db, '2026-02-21')).toBe(0);
		expect(
			t.db.select().from(expenses).where(eq(expenses.expenseRuleId, rule.id)).all()
		).toHaveLength(1);
	});

	it('skips sold or archived vehicles, and deleting the rule keeps past entries', () => {
		const { owner, asset } = car();
		const { rule } = createRule(
			t.db,
			asset.id,
			owner.id,
			'USD',
			insurance('2026-01-15'),
			'2026-01-20'
		);
		setAssetStatus(t.db, asset.id, 'sold');
		expect(generateDueExpenses(t.db, '2026-06-01')).toBe(0);
		deleteRule(t.db, asset.id, rule.id);
		const left = t.db.select().from(expenses).where(eq(expenses.assetId, asset.id)).all();
		expect(left).toHaveLength(1);
		expect(left[0].expenseRuleId).toBeNull();
	});

	it('reports the next date', () => {
		const { owner, asset } = car();
		const { rule } = createRule(
			t.db,
			asset.id,
			owner.id,
			'USD',
			insurance('2026-01-15'),
			'2026-03-20'
		);
		expect(nextDate(rule, '2026-03-20')).toBe('2026-04-15');
	});
});

// ---------------------------------------------------------------- Saved templates

describe('saved templates', () => {
	it('saves an asset’s repeating items and offers them, converted, on a km car', () => {
		const { owner, asset, meter } = car('mi');
		createScheduleItem(
			t.db,
			asset.id,
			scheduleItemSchema.parse({
				name: 'Oil',
				category: 'engine',
				meterId: meter.id,
				meterInterval: '5000',
				timeInterval: '6',
				notes: 'Synthetic only',
				partsSpec: '5 qt 0W-20'
			}),
			'2026-01-01'
		);
		createScheduleItem(
			t.db,
			asset.id,
			scheduleItemSchema.parse({
				name: 'Registration',
				category: 'paperwork',
				oneOff: 'on',
				dueDate: '2027-01-01',
				notes: '',
				partsSpec: ''
			}),
			'2026-01-01'
		);
		const items = templateItemsFromAsset(t.db, asset.id);
		// The one-off item is left out.
		expect(items).toEqual([
			{
				name: 'Oil',
				category: 'engine',
				miles: 5000,
				months: 6,
				partsSpec: '5 qt 0W-20',
				notes: 'Synthetic only'
			}
		]);
		saveTemplate(t.db, owner.id, { name: 'Mine', assetType: 'car', items });
		const [saved] = listTemplates(t.db, owner.id);

		const kmCar = createAsset(
			t.db,
			owner.id,
			{ type: 'car', name: 'Golf', meterUnit: 'km', meterValue: 2000 },
			'2026-02-01'
		);
		const offer = starterOffer('car', listMeters(t.db, kmCar.id), saved.items);
		expect(offer[0]).toMatchObject({ meterInterval: 8000, meterUnit: 'km', timeMonths: 6 });
		applyStarter(t.db, kmCar.id, 'car', offer, { hoursMeterStart: 0 }, '2026-02-01');
		expect(templateItemsFromAsset(t.db, kmCar.id)[0]).toMatchObject({
			km: 8000,
			partsSpec: '5 qt 0W-20'
		});
	});

	it('refuses to save an empty schedule', () => {
		const { owner, asset } = car();
		expect(() =>
			saveTemplate(t.db, owner.id, {
				name: 'x',
				assetType: 'car',
				items: templateItemsFromAsset(t.db, asset.id)
			})
		).toThrow('no repeating');
	});
});

// ---------------------------------------------------------------- Generic webhook

describe('generic webhook channel', () => {
	it('accepts http(s) addresses on any host, but no credentials in the URL', () => {
		expect(isWebhookUrl('http://homeassistant.local:8123/api/webhook/abc')).toBe(true);
		expect(isWebhookUrl('https://example.com/hook')).toBe(true);
		expect(isWebhookUrl('ftp://example.com/hook')).toBe(false);
		expect(isWebhookUrl('https://user:pw@example.com/hook')).toBe(false);
		expect(maskWebhook('http://ha.local:8123/api/webhook/secretabcd')).toBe('ha.local:8123 …abcd');
		expect(
			channelSchema.safeParse({ type: 'webhook', name: 'HA', url: 'http://ha.local/x' }).success
		).toBe(true);
		// A Discord channel still has to be a Discord URL.
		expect(
			channelSchema.safeParse({ type: 'discord', name: 'HA', url: 'http://ha.local/x' }).success
		).toBe(false);
	});

	it('posts the reminder as JSON and reports errors', async () => {
		const calls: RequestInit[] = [];
		const ok = new WebhookChannel('http://ha.local/hook', (_url, init) => {
			calls.push(init!);
			return Promise.resolve(new Response('', { status: 200 }));
		});
		const message = {
			title: 'Civic',
			severity: 'overdue' as const,
			lines: [{ label: 'Oil', text: '120 mi overdue' }]
		};
		expect(await ok.send(message)).toEqual({ ok: true });
		const body = JSON.parse(calls[0].body as string) as Record<string, unknown>;
		expect(body).toMatchObject({
			title: 'Civic',
			severity: 'overdue',
			url: null,
			items: [{ label: 'Oil', text: '120 mi overdue' }]
		});
		expect(calls[0].redirect).toBe('manual');
		expect(webhookPayload(message).app).toBe('Garage Log');

		const gone = new WebhookChannel('http://ha.local/hook', () =>
			Promise.resolve(new Response('', { status: 404 }))
		);
		expect(await gone.send(message)).toMatchObject({ ok: false, permanent: true });
		const flaky = new WebhookChannel('http://ha.local/hook', () =>
			Promise.resolve(new Response('', { status: 502 }))
		);
		expect(await flaky.send(message)).toMatchObject({ ok: false, permanent: false });
	});
});

// The asset table gained a column; make sure new assets have the fuel log off.
it('new assets start with the fuel log switched off', () => {
	const { asset } = car();
	expect(t.db.select().from(assets).where(eq(assets.id, asset.id)).get()?.fuelEnabled).toBe(false);
});
