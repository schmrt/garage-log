// Spending reports and the asset page's cost snapshot. Amounts are summed per currency
// and never converted; distance comes from the asset's primary meter readings.

import { and, asc, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { addMonths } from '../dates.ts';
import type { Db } from './db/index.ts';
import { assets, expenses, meterReadings, meters } from './db/schema.ts';

type Money = { currency: string; cents: number };

function sumByKey<T extends { currency: string; amountCents: number }>(
	rows: T[],
	key: (row: T) => string
): { key: string; currency: string; cents: number }[] {
	const sums = new Map<string, { key: string; currency: string; cents: number }>();
	for (const r of rows) {
		const k = key(r);
		const id = `${k}\u0000${r.currency}`;
		const entry = sums.get(id) ?? { key: k, currency: r.currency, cents: 0 };
		entry.cents += r.amountCents;
		sums.set(id, entry);
	}
	return [...sums.values()];
}

/** The primary meter of an asset, or undefined. */
function primaryMeter(db: Db, assetId: string) {
	return db
		.select()
		.from(meters)
		.where(eq(meters.assetId, assetId))
		.orderBy(desc(meters.isPrimary), asc(meters.createdAt))
		.limit(1)
		.get();
}

/**
 * The meter's value on a day: its latest reading on or before that day. If there is none
 * that early, the earliest reading after it (the meter's starting point).
 */
function meterValueOn(db: Db, meterId: string, date: string): number | null {
	const before = db
		.select({ v: meterReadings.value })
		.from(meterReadings)
		.where(and(eq(meterReadings.meterId, meterId), lte(meterReadings.date, date)))
		.orderBy(desc(meterReadings.date), desc(meterReadings.value))
		.limit(1)
		.get();
	if (before) return before.v;
	const after = db
		.select({ v: meterReadings.value })
		.from(meterReadings)
		.where(eq(meterReadings.meterId, meterId))
		.orderBy(asc(meterReadings.date), asc(meterReadings.value))
		.limit(1)
		.get();
	return after?.v ?? null;
}

/** Distance (or hours) on the primary meter between two days, or null if unknown. */
export function distanceBetween(db: Db, assetId: string, from: string | null, to: string) {
	const meter = primaryMeter(db, assetId);
	if (!meter) return null;
	const end = meterValueOn(db, meter.id, to);
	const start = from ? meterValueOn(db, meter.id, from) : meterValueOn(db, meter.id, '0000-01-01');
	if (end == null || start == null || end <= start) return null;
	return { amount: end - start, unit: meter.unit };
}

export type CostSnapshot = Money & {
	thisYear: number;
	lifetime: number;
	/** Cents per mile, kilometre or hour over the whole history, or null if unknown. */
	perUnit: { cents: number; unit: string } | null;
};

/** Spend this year, lifetime spend, and lifetime cost per mile/km, per currency used. */
export function costSnapshot(db: Db, assetId: string, today: string): CostSnapshot[] {
	const rows = db.select().from(expenses).where(eq(expenses.assetId, assetId)).all();
	const year = today.slice(0, 4);
	const distance = distanceBetween(db, assetId, null, today);
	return sumByKey(rows, () => 'all').map(({ currency, cents }) => {
		const thisYear = rows
			.filter((r) => r.currency === currency && r.date.startsWith(year))
			.reduce((sum, r) => sum + r.amountCents, 0);
		return {
			currency,
			cents,
			thisYear,
			lifetime: cents,
			perUnit: distance ? { cents: cents / distance.amount, unit: distance.unit } : null
		};
	});
}

export type SpendReport = {
	from: string;
	to: string;
	total: Money[];
	byMonth: { key: string; currency: string; cents: number }[];
	byYear: { key: string; currency: string; cents: number }[];
	byCategory: { key: string; currency: string; cents: number }[];
	byType: { key: string; currency: string; cents: number }[];
	perAsset: {
		assetId: string;
		name: string;
		currency: string;
		cents: number;
		distance: number | null;
		unit: string | null;
		perUnitCents: number | null;
	}[];
};

/** Every month from `from` to `to` as "YYYY-MM", so charts show empty months too. */
export function monthsBetween(from: string, to: string): string[] {
	const months: string[] = [];
	let cursor = `${from.slice(0, 7)}-01`;
	while (cursor.slice(0, 7) <= to.slice(0, 7) && months.length < 240) {
		months.push(cursor.slice(0, 7));
		cursor = addMonths(cursor, 1);
	}
	return months;
}

/** All the report tables for some assets over a period (inclusive dates). */
export function spendReport(db: Db, assetIds: string[], from: string, to: string): SpendReport {
	const rows =
		assetIds.length === 0
			? []
			: db
					.select()
					.from(expenses)
					.where(
						and(
							inArray(expenses.assetId, assetIds),
							gte(expenses.date, from),
							lte(expenses.date, to)
						)
					)
					.all();

	const currencies = [...new Set(rows.map((r) => r.currency))];
	const byMonthRaw = sumByKey(rows, (r) => r.date.slice(0, 7));
	// Fill in months with no spending so the chart has a bar slot for every month.
	const byMonth = currencies.flatMap((currency) =>
		monthsBetween(from, to).map((key) => ({
			key,
			currency,
			cents: byMonthRaw.find((m) => m.key === key && m.currency === currency)?.cents ?? 0
		}))
	);

	const names = new Map(
		(assetIds.length === 0
			? []
			: db
					.select({ id: assets.id, name: assets.name })
					.from(assets)
					.where(inArray(assets.id, assetIds))
					.all()
		).map((a) => [a.id, a.name])
	);
	const perAsset = sumByKey(rows, (r) => r.assetId).map(({ key, currency, cents }) => {
		const distance = distanceBetween(db, key, from, to);
		return {
			assetId: key,
			name: names.get(key) ?? '',
			currency,
			cents,
			distance: distance?.amount ?? null,
			unit: distance?.unit ?? null,
			perUnitCents: distance ? cents / distance.amount : null
		};
	});

	const byCents = (a: { cents: number }, b: { cents: number }) => b.cents - a.cents;
	return {
		from,
		to,
		total: sumByKey(rows, () => 'all').map(({ currency, cents }) => ({ currency, cents })),
		byMonth,
		byYear: sumByKey(rows, (r) => r.date.slice(0, 4)).sort((a, b) => (a.key < b.key ? -1 : 1)),
		byCategory: sumByKey(rows, (r) => r.category).sort(byCents),
		byType: sumByKey(rows, (r) => r.type ?? 'other').sort(byCents),
		perAsset: perAsset.sort(byCents)
	};
}
