// Fuel log: fill-ups for assets that have it switched on. Saving one also adds a meter reading
// and a fuel expense, both linked back to the fill-up, so each value is stored only once.

import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { economyByFillUp, economyUnitFor, type EconomyUnit, type VolumeUnit } from '../fuel.ts';
import { removeFilesFor } from './attachments.ts';
import type { Db } from './db/index.ts';
import { expenses, fuelEntries, meterReadings, meters, VOLUME_UNITS } from './db/schema.ts';
import { UserError } from './errors.ts';
import { field } from './forms.ts';
import { checkReading } from './meters.ts';
import { indexExpense, removeFromIndex } from './search.ts';

export type FuelEntry = typeof fuelEntries.$inferSelect;

export const fuelSchema = z.object({
	date: field.date('Date'),
	meterId: z.string().min(1, 'Pick a meter.'),
	odometer: field.number('Odometer'),
	volume: field.number('Amount').refine((n) => n > 0, 'Amount must be more than zero.'),
	volumeUnit: z.enum(VOLUME_UNITS),
	totalCents: field.optionalMoneyCents('Total price'),
	fullTank: field.checkbox(),
	missedPrevious: field.checkbox(),
	vendor: field.text(100),
	note: field.text(1000)
});
export type FuelInput = z.infer<typeof fuelSchema>;

const VOLUME_SHORT: Record<VolumeUnit, string> = { gal_us: 'gal', gal_uk: 'gal (UK)', l: 'L' };

/** The fuel expense's note, e.g. "12.4 gal, full tank", so the expense list says what it was. */
function expenseNote(input: FuelInput): string {
	const amount = `${Number(input.volume.toFixed(3))} ${VOLUME_SHORT[input.volumeUnit]}`;
	return [amount, input.fullTank ? 'full tank' : 'partial', input.note].filter(Boolean).join(', ');
}

/** The meter must belong to this asset and measure distance (economy needs miles or km). */
function checkMeter(db: Db, assetId: string, meterId: string) {
	const meter = db.select().from(meters).where(eq(meters.id, meterId)).get();
	if (!meter || meter.assetId !== assetId) throw new UserError('Pick a meter.', 'meterId');
	if (meter.unit === 'h')
		throw new UserError('Fill-ups need a distance meter (miles or km).', 'meterId');
	return meter;
}

/** Writes the fill-up's reading and expense to match it. Used by create and update. */
function syncLinked(
	db: Db,
	entry: FuelEntry,
	input: FuelInput,
	currency: string,
	batchId: string | null
): void {
	const reading = db
		.select()
		.from(meterReadings)
		.where(eq(meterReadings.fuelEntryId, entry.id))
		.get();
	const readingValues = {
		meterId: entry.meterId,
		date: entry.date,
		value: entry.odometer,
		note: 'Fill-up'
	};
	if (reading)
		db.update(meterReadings).set(readingValues).where(eq(meterReadings.id, reading.id)).run();
	else
		db.insert(meterReadings)
			.values({ ...readingValues, source: 'fuel', fuelEntryId: entry.id, importBatchId: batchId })
			.run();

	const expense = db.select().from(expenses).where(eq(expenses.fuelEntryId, entry.id)).get();
	if (input.totalCents == null) {
		if (expense) {
			db.delete(expenses).where(eq(expenses.id, expense.id)).run();
			removeFromIndex(db, 'expense', expense.id);
		}
		return;
	}
	const expenseValues = {
		date: entry.date,
		amountCents: input.totalCents,
		vendor: input.vendor,
		note: expenseNote(input)
	};
	if (expense) {
		db.update(expenses).set(expenseValues).where(eq(expenses.id, expense.id)).run();
		indexExpense(db, expense.id);
	} else {
		const row = db
			.insert(expenses)
			.values({
				...expenseValues,
				assetId: entry.assetId,
				category: 'Fuel',
				currency,
				fuelEntryId: entry.id,
				importBatchId: batchId
			})
			.returning()
			.get();
		indexExpense(db, row.id);
	}
}

/** Saves a fill-up with its reading and expense. Returns a warning if the odometer looks off. */
export function createFuelEntry(
	db: Db,
	assetId: string,
	currency: string,
	input: FuelInput,
	batchId: string | null = null
): { entry: FuelEntry; warning: string | null } {
	checkMeter(db, assetId, input.meterId);
	const warning = checkReading(db, input.meterId, input.date, input.odometer);
	const entry = db.transaction((tx) => {
		const row = tx
			.insert(fuelEntries)
			.values({
				assetId,
				meterId: input.meterId,
				date: input.date,
				odometer: input.odometer,
				volume: input.volume,
				volumeUnit: input.volumeUnit,
				fullTank: input.fullTank,
				missedPrevious: input.missedPrevious,
				vendor: input.vendor,
				note: input.note,
				importBatchId: batchId
			})
			.returning()
			.get();
		syncLinked(tx, row, input, currency, batchId);
		return row;
	});
	return { entry, warning };
}

export function updateFuelEntry(
	db: Db,
	assetId: string,
	entryId: string,
	currency: string,
	input: FuelInput
): void {
	const existing = getFuelEntry(db, assetId, entryId);
	if (!existing) throw new UserError('That fill-up no longer exists.');
	checkMeter(db, assetId, input.meterId);
	db.transaction((tx) => {
		const row = tx
			.update(fuelEntries)
			.set({
				meterId: input.meterId,
				date: input.date,
				odometer: input.odometer,
				volume: input.volume,
				volumeUnit: input.volumeUnit,
				fullTank: input.fullTank,
				missedPrevious: input.missedPrevious,
				vendor: input.vendor,
				note: input.note
			})
			.where(eq(fuelEntries.id, entryId))
			.returning()
			.get();
		syncLinked(tx, row, input, currency, null);
	});
}

export function getFuelEntry(db: Db, assetId: string, entryId: string): FuelEntry | undefined {
	return db
		.select()
		.from(fuelEntries)
		.where(and(eq(fuelEntries.id, entryId), eq(fuelEntries.assetId, assetId)))
		.get();
}

/** The fill-up's cost, from its linked expense (the only place the amount is stored). */
export function fuelCost(db: Db, entryId: string) {
	return db
		.select({ id: expenses.id, amountCents: expenses.amountCents, currency: expenses.currency })
		.from(expenses)
		.where(eq(expenses.fuelEntryId, entryId))
		.get();
}

/** Deletes a fill-up; its reading and expense go with it (ON DELETE CASCADE). */
export function deleteFuelEntry(db: Db, dataDir: string, assetId: string, entryId: string): void {
	const entry = getFuelEntry(db, assetId, entryId);
	if (!entry) return;
	const cost = fuelCost(db, entry.id);
	if (cost) {
		removeFilesFor(db, dataDir, { expenseId: cost.id });
		removeFromIndex(db, 'expense', cost.id);
	}
	db.delete(fuelEntries).where(eq(fuelEntries.id, entry.id)).run();
}

export type FuelRow = FuelEntry & {
	amountCents: number | null;
	currency: string | null;
	distance: number | null;
	economy: number | null;
};

/**
 * Every fill-up for an asset, newest first, with its cost and economy in the given unit.
 * Economy is worked out per meter, since two odometers cannot be compared.
 */
export function listFuel(
	db: Db,
	assetId: string,
	economyUnit: EconomyUnit
): { rows: FuelRow[]; average: number | null } {
	const entries = db
		.select({ entry: fuelEntries, amountCents: expenses.amountCents, currency: expenses.currency })
		.from(fuelEntries)
		.leftJoin(expenses, eq(expenses.fuelEntryId, fuelEntries.id))
		.where(eq(fuelEntries.assetId, assetId))
		.orderBy(desc(fuelEntries.date), desc(fuelEntries.odometer))
		.all();
	const meterRows = db.select().from(meters).where(eq(meters.assetId, assetId)).all();
	const economies = new Map<string, { distance: number | null; economy: number | null }>();
	let average: number | null = null;
	for (const meter of meterRows) {
		if (meter.unit === 'h') continue;
		const result = economyByFillUp(
			entries.filter((e) => e.entry.meterId === meter.id).map((e) => e.entry),
			meter.unit,
			economyUnit
		);
		for (const [id, row] of result.rows) economies.set(id, row);
		// The primary meter's average is the headline figure.
		if (meter.isPrimary || average == null) average = result.average ?? average;
	}
	return {
		rows: entries.map((e) => ({
			...e.entry,
			amountCents: e.amountCents,
			currency: e.currency,
			distance: economies.get(e.entry.id)?.distance ?? null,
			economy: economies.get(e.entry.id)?.economy ?? null
		})),
		average
	};
}

export { economyUnitFor };
