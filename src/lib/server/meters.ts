// Meters (odometer, engine hours, ride hours) and their readings.
// A meter's current value is its latest reading by date; see docs/REQUIREMENTS.md, Data model.

import { and, asc, count, desc, eq, gt, lte, max, min } from 'drizzle-orm';
import type { MeterUnit } from '../asset-types.ts';
import type { Db } from './db/index.ts';
import { meterReadings, meters } from './db/schema.ts';
import { UserError } from './errors.ts';

export type Meter = typeof meters.$inferSelect;
export type MeterReading = typeof meterReadings.$inferSelect;
export type MeterWithValue = Meter & {
	currentValue: number | null;
	lastReadingDate: string | null;
};

/** Latest reading by date; if two share a date, the one entered last wins. */
export function latestReading(db: Db, meterId: string): MeterReading | undefined {
	return db
		.select()
		.from(meterReadings)
		.where(eq(meterReadings.meterId, meterId))
		.orderBy(desc(meterReadings.date), desc(meterReadings.createdAt))
		.limit(1)
		.get();
}

/** An asset's meters, primary first, each with its current value. */
export function listMeters(db: Db, assetId: string): MeterWithValue[] {
	const rows = db
		.select()
		.from(meters)
		.where(eq(meters.assetId, assetId))
		.orderBy(desc(meters.isPrimary), asc(meters.createdAt))
		.all();
	return rows.map((meter) => {
		const latest = latestReading(db, meter.id);
		return { ...meter, currentValue: latest?.value ?? null, lastReadingDate: latest?.date ?? null };
	});
}

export function getMeter(db: Db, meterId: string): Meter | undefined {
	return db.select().from(meters).where(eq(meters.id, meterId)).get();
}

/** Adds a meter. The first meter on an asset is always primary. */
export function addMeter(db: Db, assetId: string, input: { name: string; unit: MeterUnit }): Meter {
	const existing = db.select({ n: count() }).from(meters).where(eq(meters.assetId, assetId)).get();
	return db
		.insert(meters)
		.values({ assetId, name: input.name, unit: input.unit, isPrimary: (existing?.n ?? 0) === 0 })
		.returning()
		.get();
}

export function renameMeter(db: Db, meterId: string, name: string): void {
	db.update(meters).set({ name }).where(eq(meters.id, meterId)).run();
}

/** Makes one meter the primary (shown on the garage card) and clears the flag on the rest. */
export function setPrimaryMeter(db: Db, assetId: string, meterId: string): void {
	db.transaction((tx) => {
		tx.update(meters).set({ isPrimary: false }).where(eq(meters.assetId, assetId)).run();
		tx.update(meters)
			.set({ isPrimary: true })
			.where(and(eq(meters.id, meterId), eq(meters.assetId, assetId)))
			.run();
	});
}

/** Deletes a meter and its readings. An asset must keep at least one meter. */
export function deleteMeter(db: Db, assetId: string, meterId: string): void {
	const all = db.select().from(meters).where(eq(meters.assetId, assetId)).all();
	const meter = all.find((m) => m.id === meterId);
	if (!meter) return;
	if (all.length === 1) throw new UserError('An asset needs at least one meter.');
	db.transaction((tx) => {
		tx.delete(meters).where(eq(meters.id, meterId)).run();
		if (meter.isPrimary) {
			const next = all.find((m) => m.id !== meterId)!;
			tx.update(meters).set({ isPrimary: true }).where(eq(meters.id, next.id)).run();
		}
	});
}

/**
 * A warning when a new reading does not fit the others: lower than one dated earlier,
 * or higher than one dated later. Meters can be replaced or mistyped, so this warns
 * but never blocks (see Rules in docs/REQUIREMENTS.md).
 */
export function checkReading(db: Db, meterId: string, date: string, value: number): string | null {
	const highestBefore = db
		.select({ v: max(meterReadings.value) })
		.from(meterReadings)
		.where(and(eq(meterReadings.meterId, meterId), lte(meterReadings.date, date)))
		.get()?.v;
	if (highestBefore != null && value < highestBefore) {
		return `This is lower than an earlier reading (${highestBefore}). It was saved anyway.`;
	}
	const lowestAfter = db
		.select({ v: min(meterReadings.value) })
		.from(meterReadings)
		.where(and(eq(meterReadings.meterId, meterId), gt(meterReadings.date, date)))
		.get()?.v;
	if (lowestAfter != null && value > lowestAfter) {
		return `This is higher than a later reading (${lowestAfter}). It was saved anyway.`;
	}
	return null;
}

export function addReading(
	db: Db,
	meterId: string,
	input: {
		date: string;
		value: number;
		note?: string;
		source?: MeterReading['source'];
	}
): { reading: MeterReading; warning: string | null } {
	const warning = checkReading(db, meterId, input.date, input.value);
	const reading = db
		.insert(meterReadings)
		.values({
			meterId,
			date: input.date,
			value: input.value,
			note: input.note ?? '',
			source: input.source ?? 'manual'
		})
		.returning()
		.get();
	return { reading, warning };
}

/** Recent readings across all of an asset's meters, newest first. */
export function listReadings(db: Db, assetId: string, limit = 100) {
	return db
		.select({
			id: meterReadings.id,
			date: meterReadings.date,
			value: meterReadings.value,
			source: meterReadings.source,
			note: meterReadings.note,
			meterName: meters.name,
			unit: meters.unit
		})
		.from(meterReadings)
		.innerJoin(meters, eq(meters.id, meterReadings.meterId))
		.where(eq(meters.assetId, assetId))
		.orderBy(desc(meterReadings.date), desc(meterReadings.createdAt))
		.limit(limit)
		.all();
}

/** Deletes a reading, but only if it belongs to the given asset (checked by the caller's access). */
export function deleteReading(db: Db, assetId: string, readingId: string): void {
	const row = db
		.select({ id: meterReadings.id })
		.from(meterReadings)
		.innerJoin(meters, eq(meters.id, meterReadings.meterId))
		.where(and(eq(meterReadings.id, readingId), eq(meters.assetId, assetId)))
		.get();
	if (row) db.delete(meterReadings).where(eq(meterReadings.id, row.id)).run();
}
