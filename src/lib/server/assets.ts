// Assets (vehicles and equipment): create, edit, archive, delete, and the garage list
// with each user's own card order. Callers check access with access.ts first.

import { and, asc, eq, inArray, max, or } from 'drizzle-orm';
import { z } from 'zod';
import {
	ASSET_STATUSES,
	ASSET_TYPES,
	METER_UNITS,
	meterNameFor,
	type AssetStatus
} from '../asset-types.ts';
import type { AssetRole } from './access.ts';
import type { Db } from './db/index.ts';
import { assetShares, assets, garagePositions } from './db/schema.ts';
import { removeAssetFiles } from './files.ts';
import { field } from './forms.ts';
import { addMeter, addReading, listMeters } from './meters.ts';
import { indexAsset, removeAssetFromIndex } from './search.ts';

export type Asset = typeof assets.$inferSelect;

/** Fields on the "Add vehicle" form: just enough to get started. */
export const newAssetSchema = z.object({
	type: z.enum(ASSET_TYPES, { error: 'Pick a type.' }),
	name: field.requiredText('Name', 80),
	meterUnit: z.enum(METER_UNITS),
	meterValue: field.number('Current reading')
});

/** Fields on the asset details form. */
export const assetDetailsSchema = z.object({
	type: z.enum(ASSET_TYPES, { error: 'Pick a type.' }),
	name: field.requiredText('Name', 80),
	make: field.text(60),
	model: field.text(60),
	year: z.preprocess(
		(value) => (value === '' ? undefined : value),
		z.coerce
			.number({ error: 'Year must be a number.' })
			.int('Year must be a whole number.')
			.min(1885, 'That year looks too early.')
			.max(new Date().getFullYear() + 2, 'That year is in the future.')
			.optional()
	),
	vin: field.text(40),
	plate: field.text(20),
	purchaseDate: field.optionalDate('Purchase date'),
	purchasePriceCents: field.optionalMoneyCents('Purchase price'),
	notes: field.text(5000)
});

/**
 * Creates an asset owned by `ownerId` with its first meter and a starting reading,
 * and puts it last in the owner's garage. All in one transaction.
 */
export function createAsset(
	db: Db,
	ownerId: string,
	input: z.infer<typeof newAssetSchema>,
	today: string
): Asset {
	return db.transaction((tx) => {
		const asset = tx
			.insert(assets)
			.values({ ownerId, type: input.type, name: input.name })
			.returning()
			.get();
		const meter = addMeter(tx, asset.id, {
			name: meterNameFor(input.type, input.meterUnit),
			unit: input.meterUnit
		});
		addReading(tx, meter.id, { date: today, value: input.meterValue, note: 'Starting reading' });
		appendToGarage(tx, ownerId, asset.id);
		indexAsset(tx, asset.id);
		return asset;
	});
}

export function updateAssetDetails(
	db: Db,
	assetId: string,
	input: z.infer<typeof assetDetailsSchema>
): void {
	db.update(assets)
		.set({
			...input,
			year: input.year ?? null,
			purchaseDate: input.purchaseDate ?? null,
			purchasePriceCents: input.purchasePriceCents ?? null
		})
		.where(eq(assets.id, assetId))
		.run();
	indexAsset(db, assetId);
}

/** Archive, mark sold or reactivate. Archived and sold assets keep all history. */
export function setAssetStatus(db: Db, assetId: string, status: AssetStatus): void {
	if (!ASSET_STATUSES.includes(status)) return;
	db.update(assets).set({ status }).where(eq(assets.id, assetId)).run();
}

/** Optional sections an owner can switch on per asset. Only the fuel log for now. */
export function setAssetFeatures(
	db: Db,
	assetId: string,
	features: { fuelEnabled: boolean }
): void {
	db.update(assets).set(features).where(eq(assets.id, assetId)).run();
}

export function setHero(db: Db, assetId: string, heroImage: string | null): void {
	db.update(assets)
		.set({ heroImage, heroFocusX: 50, heroFocusY: 50 })
		.where(eq(assets.id, assetId))
		.run();
}

export function setHeroFocus(db: Db, assetId: string, x: number, y: number): void {
	const clamp = (n: number) => Math.min(100, Math.max(0, n));
	db.update(assets)
		.set({ heroFocusX: clamp(x), heroFocusY: clamp(y) })
		.where(eq(assets.id, assetId))
		.run();
}

/**
 * Deletes an asset, everything recorded against it (via foreign-key cascades),
 * and its files on disk. Cannot be undone; the page asks for the name typed back first.
 */
export function deleteAssetCompletely(db: Db, dataDir: string, assetId: string): void {
	db.delete(assets).where(eq(assets.id, assetId)).run();
	removeAssetFromIndex(db, assetId);
	removeAssetFiles(dataDir, assetId);
}

// ---------------------------------------------------------------- Garage

export type GarageCard = {
	asset: Asset;
	role: AssetRole;
	primaryMeter: { name: string; unit: string; value: number | null } | null;
};

/**
 * The assets a user can see (owned or shared with them), in the user's own order.
 * Assets without a saved position (for example, newly shared ones) go at the end, oldest first.
 */
export function listGarage(
	db: Db,
	userId: string,
	options: { show: 'active' | 'inactive' }
): GarageCard[] {
	const shared = db
		.select({ assetId: assetShares.assetId, role: assetShares.role })
		.from(assetShares)
		.where(eq(assetShares.userId, userId))
		.all();
	const sharedRole = new Map(shared.map((s) => [s.assetId, s.role]));

	const visibility = or(
		eq(assets.ownerId, userId),
		shared.length > 0 ? inArray(assets.id, [...sharedRole.keys()]) : undefined
	);
	const statusFilter =
		options.show === 'active'
			? eq(assets.status, 'active')
			: inArray(assets.status, ['archived', 'sold']);

	const rows = db
		.select({ asset: assets, position: garagePositions.position })
		.from(assets)
		.leftJoin(
			garagePositions,
			and(eq(garagePositions.assetId, assets.id), eq(garagePositions.userId, userId))
		)
		.where(and(visibility, statusFilter))
		.orderBy(asc(assets.createdAt))
		.all();

	// Positioned cards first by position; unpositioned keep creation order after them.
	rows.sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity));

	return rows.map(({ asset }) => {
		const primary = listMeters(db, asset.id)[0];
		return {
			asset,
			role: asset.ownerId === userId ? 'owner' : (sharedRole.get(asset.id) ?? 'viewer'),
			primaryMeter: primary
				? { name: primary.name, unit: primary.unit, value: primary.currentValue }
				: null
		};
	});
}

/** Saves a user's whole card order from a list of asset IDs (used by drag and drop). */
export function setGarageOrder(db: Db, userId: string, assetIds: string[]): void {
	db.transaction((tx) => {
		assetIds.forEach((assetId, position) => {
			tx.insert(garagePositions)
				.values({ userId, assetId, position })
				.onConflictDoUpdate({
					target: [garagePositions.userId, garagePositions.assetId],
					set: { position }
				})
				.run();
		});
	});
}

/** Moves one card up or down by one place (used by the buttons on touch screens). */
export function moveInGarage(
	db: Db,
	userId: string,
	orderedIds: string[],
	assetId: string,
	direction: 'up' | 'down'
): void {
	const index = orderedIds.indexOf(assetId);
	const swapWith = direction === 'up' ? index - 1 : index + 1;
	if (index === -1 || swapWith < 0 || swapWith >= orderedIds.length) return;
	const next = [...orderedIds];
	[next[index], next[swapWith]] = [next[swapWith], next[index]];
	setGarageOrder(db, userId, next);
}

function appendToGarage(db: Db, userId: string, assetId: string): void {
	const last = db
		.select({ p: max(garagePositions.position) })
		.from(garagePositions)
		.where(eq(garagePositions.userId, userId))
		.get()?.p;
	db.insert(garagePositions)
		.values({ userId, assetId, position: (last ?? -1) + 1 })
		.onConflictDoNothing()
		.run();
}
