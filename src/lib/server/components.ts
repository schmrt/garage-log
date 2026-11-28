// Components: parts with their own life (tire sets, chains, batteries) that are installed on,
// removed from and moved between assets. Their use is worked out from the assets' meters.

import { and, asc, desc, eq, isNull, lte } from 'drizzle-orm';
import { z } from 'zod';
import type { MeterUnit } from '../asset-types.ts';
import type { Db } from './db/index.ts';
import {
	COMPONENT_TYPES,
	componentInstallations,
	components,
	meterReadings,
	meters,
	serviceLineItems
} from './db/schema.ts';
import { UserError } from './errors.ts';
import { field } from './forms.ts';
import { listMeters } from './meters.ts';
import { createServiceRecord } from './service.ts';

export type Component = typeof components.$inferSelect;
export type Installation = typeof componentInstallations.$inferSelect;

export const componentSchema = z.object({
	name: field.requiredText('Name', 80),
	type: z.enum(COMPONENT_TYPES).default('other'),
	brand: field.text(80),
	partNumber: field.text(80),
	purchaseDate: field.optionalDate('Purchase date'),
	costCents: field.optionalMoneyCents('Cost'),
	notes: field.text(2000)
});
export type ComponentInput = z.infer<typeof componentSchema>;

/** Meter values entered when installing or removing; blank means "use the latest reading". */
export const movementSchema = z.object({
	date: field.date('Date'),
	distance: field.optionalNumber('Mileage'),
	hours: field.optionalNumber('Hours'),
	logService: field.checkbox()
});
export type Movement = z.infer<typeof movementSchema>;

// ---------------------------------------------------------------- Use

/** A meter's value on a day: its latest reading on or before that day. */
function readingAt(db: Db, meterId: string, date: string): number | null {
	return (
		db
			.select({ value: meterReadings.value })
			.from(meterReadings)
			.where(and(eq(meterReadings.meterId, meterId), lte(meterReadings.date, date)))
			.orderBy(desc(meterReadings.date), desc(meterReadings.createdAt))
			.limit(1)
			.get()?.value ?? null
	);
}

function installations(db: Db, componentId: string): Installation[] {
	return db
		.select()
		.from(componentInstallations)
		.where(eq(componentInstallations.componentId, componentId))
		.orderBy(asc(componentInstallations.installedDate), asc(componentInstallations.createdAt))
		.all();
}

/**
 * How much a component had been used by a date, in one unit, summed over every time it was
 * installed. Installations on a meter of another unit (km while asking for mi) are not counted:
 * stored values are never converted.
 */
export function componentUseAt(db: Db, componentId: string, unit: MeterUnit, date: string): number {
	const unitOf = new Map(
		db
			.select()
			.from(meters)
			.all()
			.map((m) => [m.id, m.unit])
	);
	let total = 0;
	for (const inst of installations(db, componentId)) {
		if (inst.installedDate > date) continue;
		const isHours = unit === 'h';
		const meterId = isHours ? inst.hoursMeterId : inst.distanceMeterId;
		const start = isHours ? inst.hoursStart : inst.distanceStart;
		const end = isHours ? inst.hoursEnd : inst.distanceEnd;
		if (!meterId || start == null || unitOf.get(meterId) !== unit) continue;
		const finished = inst.removedDate != null && inst.removedDate <= date;
		const value = finished ? end : readingAt(db, meterId, date);
		if (value != null) total += Math.max(0, value - start);
	}
	return total;
}

/** Lifetime use per unit (e.g. { mi: 1840, h: 52 }), up to today. */
export function lifetimeUse(
	db: Db,
	componentId: string,
	today: string
): Partial<Record<MeterUnit, number>> {
	const units = new Set<MeterUnit>();
	const unitOf = new Map(
		db
			.select()
			.from(meters)
			.all()
			.map((m) => [m.id, m.unit])
	);
	for (const inst of installations(db, componentId)) {
		const d = inst.distanceMeterId && unitOf.get(inst.distanceMeterId);
		const h = inst.hoursMeterId && unitOf.get(inst.hoursMeterId);
		if (d) units.add(d);
		if (h) units.add(h);
	}
	const result: Partial<Record<MeterUnit, number>> = {};
	for (const unit of units) result[unit] = componentUseAt(db, componentId, unit, today);
	return result;
}

// ---------------------------------------------------------------- Reading

export function getComponent(db: Db, assetId: string, componentId: string): Component | undefined {
	return db
		.select()
		.from(components)
		.where(and(eq(components.id, componentId), eq(components.assetId, assetId)))
		.get();
}

function ownComponent(db: Db, assetId: string, componentId: string): Component {
	const c = getComponent(db, assetId, componentId);
	if (!c) throw new UserError('That component no longer exists.');
	return c;
}

/** Components on this asset or last on it (on the shelf or retired), with lifetime use. */
export function listComponents(db: Db, assetId: string, today: string) {
	return db
		.select()
		.from(components)
		.where(eq(components.assetId, assetId))
		.orderBy(asc(components.name))
		.all()
		.map((c) => ({ ...c, use: lifetimeUse(db, c.id, today) }));
}

/** Installed components on an asset, for choosing what a schedule item is measured on. */
export function installedComponents(db: Db, assetId: string) {
	return db
		.select({ id: components.id, name: components.name })
		.from(components)
		.where(and(eq(components.assetId, assetId), eq(components.status, 'installed')))
		.orderBy(asc(components.name))
		.all();
}

export function componentDetails(db: Db, assetId: string, componentId: string, today: string) {
	const c = getComponent(db, assetId, componentId);
	if (!c) return undefined;
	const use = lifetimeUse(db, c.id, today);
	const unitOf = new Map(
		db
			.select()
			.from(meters)
			.all()
			.map((m) => [m.id, m.unit])
	);
	return {
		component: c,
		use,
		installations: installations(db, c.id).map((i) => ({
			...i,
			distanceUnit: i.distanceMeterId ? (unitOf.get(i.distanceMeterId) ?? null) : null
		})),
		/** Cost per mile, km or hour, for a component with a cost and some use. */
		costPer: Object.entries(use)
			.filter(([, v]) => v > 0 && c.costCents != null)
			.map(([unit, v]) => ({ unit: unit as MeterUnit, cents: c.costCents! / v }))
	};
}

// ---------------------------------------------------------------- Changing

export function createComponent(
	db: Db,
	assetId: string,
	currency: string,
	input: ComponentInput
): Component {
	return db
		.insert(components)
		.values({
			assetId,
			currency,
			...input,
			purchaseDate: input.purchaseDate ?? null,
			costCents: input.costCents ?? null,
			status: 'shelf'
		})
		.returning()
		.get();
}

export function updateComponent(
	db: Db,
	assetId: string,
	componentId: string,
	input: ComponentInput
): void {
	ownComponent(db, assetId, componentId);
	db.update(components)
		.set({ ...input, purchaseDate: input.purchaseDate ?? null, costCents: input.costCents ?? null })
		.where(eq(components.id, componentId))
		.run();
}

export function deleteComponent(db: Db, assetId: string, componentId: string): void {
	ownComponent(db, assetId, componentId);
	db.delete(components).where(eq(components.id, componentId)).run();
}

/** The asset's first distance meter and hours meter, with the value to record for each. */
function meterValues(db: Db, assetId: string, m: Movement) {
	const all = listMeters(db, assetId);
	const distance = all.find((x) => x.unit !== 'h');
	const hours = all.find((x) => x.unit === 'h');
	const valueFor = (meter: (typeof all)[number] | undefined, typed: number | undefined) =>
		meter ? (typed ?? readingAt(db, meter.id, m.date) ?? meter.currentValue ?? 0) : null;
	return {
		distance,
		hours,
		distanceValue: valueFor(distance, m.distance),
		hoursValue: valueFor(hours, m.hours)
	};
}

/** Optionally logs an install, removal or retirement as a service record line. */
function logMovement(
	db: Db,
	assetId: string,
	component: Component,
	action: 'install' | 'remove' | 'retire',
	m: Movement,
	values: ReturnType<typeof meterValues>,
	currency: string
): void {
	if (!m.logService) return;
	const verb = { install: 'Installed', remove: 'Removed', retire: 'Retired' }[action];
	const readings = [
		values.distance && m.distance != null
			? { meterId: values.distance.id, value: m.distance }
			: null,
		values.hours && m.hours != null ? { meterId: values.hours.id, value: m.hours } : null
	].filter((r): r is { meterId: string; value: number } => r !== null);
	const { record } = createServiceRecord(
		db,
		assetId,
		{
			date: m.date,
			performedBy: 'self',
			shopName: '',
			notes: '',
			tags: '',
			costCents: null,
			readings,
			lines: [
				{
					scheduleItemId: null,
					description: `${verb} ${component.name}`,
					type: 'service',
					parts: component.partNumber
				}
			]
		},
		currency
	);
	db.update(serviceLineItems)
		.set({ componentId: component.id, componentAction: action })
		.where(eq(serviceLineItems.serviceRecordId, record.id))
		.run();
}

/**
 * Installs a shelved component on an asset (this one or another the user can edit; the caller
 * checks that). The component then belongs to that asset's Components tab.
 */
export function installComponent(
	db: Db,
	fromAssetId: string,
	componentId: string,
	targetAssetId: string,
	m: Movement,
	currency: string
): void {
	const c = ownComponent(db, fromAssetId, componentId);
	if (c.status === 'installed') throw new UserError('Remove it first; it is installed.');
	if (c.status === 'retired') throw new UserError('Retired components cannot be installed.');
	const last = installations(db, c.id).at(-1);
	if (last?.removedDate && m.date < last.removedDate)
		throw new UserError('That is before it was last removed.', 'date');
	const values = meterValues(db, targetAssetId, m);
	if (!values.distance && !values.hours) throw new UserError('That vehicle has no meters.');
	db.transaction((tx) => {
		tx.insert(componentInstallations)
			.values({
				componentId: c.id,
				assetId: targetAssetId,
				installedDate: m.date,
				distanceMeterId: values.distance?.id ?? null,
				distanceStart: values.distanceValue,
				hoursMeterId: values.hours?.id ?? null,
				hoursStart: values.hoursValue
			})
			.run();
		tx.update(components)
			.set({ assetId: targetAssetId, status: 'installed' })
			.where(eq(components.id, c.id))
			.run();
		logMovement(tx, targetAssetId, c, 'install', m, values, currency);
	});
}

/** Removes an installed component to the shelf, or retires it. Records the end readings. */
export function removeComponent(
	db: Db,
	assetId: string,
	componentId: string,
	m: Movement,
	retire: boolean,
	currency: string
): void {
	const c = ownComponent(db, assetId, componentId);
	if (c.status === 'retired') throw new UserError('It is already retired.');
	const open = db
		.select()
		.from(componentInstallations)
		.where(
			and(eq(componentInstallations.componentId, c.id), isNull(componentInstallations.removedDate))
		)
		.get();
	if (open && m.date < open.installedDate)
		throw new UserError('That is before it was installed.', 'date');
	const values = meterValues(db, assetId, m);
	db.transaction((tx) => {
		if (open)
			tx.update(componentInstallations)
				.set({
					removedDate: m.date,
					distanceEnd: open.distanceMeterId ? values.distanceValue : null,
					hoursEnd: open.hoursMeterId ? values.hoursValue : null
				})
				.where(eq(componentInstallations.id, open.id))
				.run();
		tx.update(components)
			.set(retire ? { status: 'retired', retiredDate: m.date } : { status: 'shelf' })
			.where(eq(components.id, c.id))
			.run();
		if (open || retire)
			logMovement(tx, assetId, c, retire ? 'retire' : 'remove', m, values, currency);
	});
}
