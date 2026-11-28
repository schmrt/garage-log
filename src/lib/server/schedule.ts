// Maintenance schedule items: create, edit, skip, snooze, the starter offer, and the
// due status of every item (gathering history from the database for the pure module in due.ts).

import { and, asc, desc, eq, inArray, lte } from 'drizzle-orm';
import { z } from 'zod';
import type { AssetType, MeterUnit } from '../asset-types.ts';
import {
	compareUrgency,
	computeDue,
	dailyUsageRate,
	type Completion,
	type DueResult,
	type Snooze
} from '../due.ts';
import { SCHEDULE_CATEGORIES, TIME_UNITS } from '../schedule-types.ts';
import {
	kmToTidyMiles,
	milesToTidyKm,
	STARTER_TEMPLATES,
	type TemplateItem
} from '../templates/maintenance.ts';
import type { Db } from './db/index.ts';
import {
	components,
	meterReadings,
	meters,
	scheduleEvents,
	scheduleItems,
	serviceLineItems,
	serviceRecords
} from './db/schema.ts';
import { UserError } from './errors.ts';
import { field } from './forms.ts';
import { addMeter, addReading, latestReading, listMeters, type Meter } from './meters.ts';
import { indexScheduleItem, removeFromIndex } from './search.ts';
import { componentUseAt } from './components.ts';

export type ScheduleItem = typeof scheduleItems.$inferSelect;
export type ScheduleItemWithDue = {
	item: ScheduleItem;
	due: DueResult;
	meter: { id: string; name: string; unit: MeterUnit } | null;
};

// ---------------------------------------------------------------- Form input

const optionalInt = (label: string) =>
	z.preprocess(
		(v) => (v === '' || v == null ? undefined : v),
		z.coerce
			.number({ error: `${label} must be a number.` })
			.int(`${label} must be a whole number.`)
			.min(1, `${label} must be at least 1.`)
			.max(1200, `${label} is too large.`)
			.optional()
	);

/** The add/edit schedule item form. Rules that involve several fields are checked below. */
export const scheduleItemSchema = z
	.object({
		name: field.requiredText('Name', 80),
		category: z.enum(SCHEDULE_CATEGORIES),
		meterId: z.string().optional().default(''),
		/** Measure on a component's own use instead of the asset's meter (blank = the asset). */
		componentId: z.string().optional().default(''),
		oneOff: field.checkbox(),
		meterInterval: field.optionalNumber('Distance or hours interval'),
		timeInterval: optionalInt('Time interval'),
		timeUnit: z.enum(TIME_UNITS).default('months'),
		dueDate: field.optionalDate('Due date'),
		dueMeter: field.optionalNumber('Due reading'),
		leadMeter: field.optionalNumber('Reminder lead'),
		leadDays: optionalInt('Reminder lead (days)'),
		lastDone: z.enum(['unknown', 'known']).default('unknown'),
		lastDoneDate: field.optionalDate('Last done date'),
		lastDoneMeter: field.optionalNumber('Last done reading'),
		notes: field.text(2000),
		partsSpec: field.text(500)
	})
	.superRefine((v, ctx) => {
		const issue = (path: string, message: string) =>
			ctx.addIssue({ code: 'custom', path: [path], message });
		if (v.oneOff) {
			if (!v.dueDate && v.dueMeter == null)
				issue('dueDate', 'Give a due date, a due reading, or both.');
			if (v.dueMeter != null && !v.meterId)
				issue('meterId', 'Pick the meter the due reading is on.');
		} else {
			if (!v.meterInterval && !v.timeInterval) {
				issue('meterInterval', 'Give a distance/hours interval, a time interval, or both.');
			}
			if (v.meterInterval && !v.meterId)
				issue('meterId', 'Pick the meter the interval is measured on.');
		}
		if (v.lastDone === 'known' && !v.lastDoneDate) issue('lastDoneDate', 'When was it last done?');
		if (v.componentId && !v.meterId)
			issue('meterId', 'Pick the meter whose unit the component is measured in.');
	});

export type ScheduleItemInput = z.infer<typeof scheduleItemSchema>;

function checkMeterBelongs(db: Db, assetId: string, meterId: string | undefined): Meter | null {
	if (!meterId) return null;
	const meter = db.select().from(meters).where(eq(meters.id, meterId)).get();
	if (!meter || meter.assetId !== assetId) throw new UserError('Pick a meter.', 'meterId');
	return meter;
}

/** A component may only be chosen if it is on this asset. */
function checkComponentBelongs(db: Db, assetId: string, componentId: string | undefined) {
	if (!componentId) return null;
	const c = db
		.select()
		.from(components)
		.where(and(eq(components.id, componentId), eq(components.assetId, assetId)))
		.get();
	if (!c) throw new UserError('Pick a component on this vehicle.', 'componentId');
	return c;
}

/** Turns form input into column values, working out the baseline ("counting starts from"). */
function toColumns(db: Db, assetId: string, input: ScheduleItemInput, today: string) {
	const meter = checkMeterBelongs(db, assetId, input.meterId);
	const component = checkComponentBelongs(db, assetId, input.componentId);
	const known = input.lastDone === 'known' && input.lastDoneDate;
	if (known && input.lastDoneDate! > today) {
		throw new UserError('Last done cannot be in the future.', 'lastDoneDate');
	}
	return {
		name: input.name,
		category: input.category,
		meterId: meter?.id ?? null,
		oneOff: input.oneOff,
		meterInterval: input.oneOff ? null : (input.meterInterval ?? null),
		timeInterval: input.oneOff ? null : (input.timeInterval ?? null),
		timeUnit: input.timeUnit,
		dueDate: input.oneOff ? (input.dueDate ?? null) : null,
		dueMeter: input.oneOff ? (input.dueMeter ?? null) : null,
		leadMeter: input.leadMeter ?? null,
		leadDays: input.leadDays ?? null,
		// "Never / unknown" counts from today's date and today's reading.
		baselineDate: known ? input.lastDoneDate! : today,
		// For a component item, readings are the component's own use, not the odometer.
		baselineMeter: known
			? (input.lastDoneMeter ?? null)
			: meter && component
				? componentUseAt(db, component.id, meter.unit, today)
				: meter
					? (latestReading(db, meter.id)?.value ?? null)
					: null,
		componentId: component?.id ?? null,
		notes: input.notes,
		partsSpec: input.partsSpec
	};
}

export function createScheduleItem(
	db: Db,
	assetId: string,
	input: ScheduleItemInput,
	today: string
): ScheduleItem {
	const item = db
		.insert(scheduleItems)
		.values({ assetId, ...toColumns(db, assetId, input, today) })
		.returning()
		.get();
	indexScheduleItem(db, item.id);
	return item;
}

export function updateScheduleItem(
	db: Db,
	assetId: string,
	itemId: string,
	input: ScheduleItemInput,
	today: string
): void {
	db.update(scheduleItems)
		.set(toColumns(db, assetId, input, today))
		.where(and(eq(scheduleItems.id, itemId), eq(scheduleItems.assetId, assetId)))
		.run();
	indexScheduleItem(db, itemId);
}

export function getScheduleItem(db: Db, assetId: string, itemId: string): ScheduleItem | undefined {
	return db
		.select()
		.from(scheduleItems)
		.where(and(eq(scheduleItems.id, itemId), eq(scheduleItems.assetId, assetId)))
		.get();
}

export function setScheduleItemActive(
	db: Db,
	assetId: string,
	itemId: string,
	active: boolean
): void {
	db.update(scheduleItems)
		.set({ active })
		.where(and(eq(scheduleItems.id, itemId), eq(scheduleItems.assetId, assetId)))
		.run();
}

/** A muted item still shows as due but sends no reminders. */
export function setScheduleItemMuted(
	db: Db,
	assetId: string,
	itemId: string,
	muted: boolean
): void {
	db.update(scheduleItems)
		.set({ muted })
		.where(and(eq(scheduleItems.id, itemId), eq(scheduleItems.assetId, assetId)))
		.run();
}

/** Deletes the item. Past service records keep their line text; only the link is cleared. */
export function deleteScheduleItem(db: Db, assetId: string, itemId: string): void {
	db.delete(scheduleItems)
		.where(and(eq(scheduleItems.id, itemId), eq(scheduleItems.assetId, assetId)))
		.run();
	removeFromIndex(db, 'schedule', itemId);
}

/** Skip this occurrence: the interval restarts today, at today's reading, without a service. */
export function skipScheduleItem(db: Db, assetId: string, itemId: string, today: string): void {
	const item = getScheduleItem(db, assetId, itemId);
	if (!item) return;
	const meterValue = item.meterId ? (latestReading(db, item.meterId)?.value ?? null) : null;
	db.insert(scheduleEvents)
		.values({ scheduleItemId: item.id, kind: 'skip', date: today, meterValue })
		.run();
}

/** Snooze this occurrence by some days and/or meter units. Ends when the work is next done. */
export function snoozeScheduleItem(
	db: Db,
	assetId: string,
	itemId: string,
	snooze: { days: number | null; meter: number | null },
	today: string
): void {
	const item = getScheduleItem(db, assetId, itemId);
	if (!item) return;
	if (!snooze.days && !snooze.meter) throw new UserError('Snooze by some days or some distance.');
	db.insert(scheduleEvents)
		.values({
			scheduleItemId: item.id,
			kind: 'snooze',
			date: today,
			snoozeDays: snooze.days,
			snoozeMeter: snooze.meter
		})
		.run();
}

// ---------------------------------------------------------------- Due status

/** Every completion of the given items: services (from service records) and skips. */
function loadCompletions(db: Db, items: ScheduleItem[]): Map<string, Completion[]> {
	const result = new Map<string, Completion[]>(items.map((i) => [i.id, []]));
	if (items.length === 0) return result;
	const ids = items.map((i) => i.id);
	const meterOf = new Map(items.map((i) => [i.id, i.meterId]));

	const services = db
		.select({
			itemId: serviceLineItems.scheduleItemId,
			recordId: serviceRecords.id,
			date: serviceRecords.date
		})
		.from(serviceLineItems)
		.innerJoin(serviceRecords, eq(serviceRecords.id, serviceLineItems.serviceRecordId))
		.where(inArray(serviceLineItems.scheduleItemId, ids))
		.all();
	for (const s of services) {
		const meterId = meterOf.get(s.itemId!);
		result.get(s.itemId!)!.push({
			date: s.date,
			meterValue: meterId ? meterValueAtService(db, meterId, s.recordId, s.date) : null,
			kind: 'service'
		});
	}

	const skips = db
		.select()
		.from(scheduleEvents)
		.where(and(inArray(scheduleEvents.scheduleItemId, ids), eq(scheduleEvents.kind, 'skip')))
		.all();
	for (const s of skips) {
		result.get(s.scheduleItemId)!.push({ date: s.date, meterValue: s.meterValue, kind: 'skip' });
	}
	return result;
}

/**
 * The meter value when a service was done: the reading entered on the service record,
 * or else the latest reading on or before that day.
 */
function meterValueAtService(
	db: Db,
	meterId: string,
	recordId: string,
	date: string
): number | null {
	const onRecord = db
		.select({ value: meterReadings.value })
		.from(meterReadings)
		.where(and(eq(meterReadings.meterId, meterId), eq(meterReadings.serviceRecordId, recordId)))
		.get();
	if (onRecord) return onRecord.value;
	const before = db
		.select({ value: meterReadings.value })
		.from(meterReadings)
		.where(and(eq(meterReadings.meterId, meterId), lte(meterReadings.date, date)))
		.orderBy(desc(meterReadings.date), desc(meterReadings.createdAt))
		.limit(1)
		.get();
	return before?.value ?? null;
}

function loadSnoozes(db: Db, items: ScheduleItem[]): Map<string, Snooze[]> {
	const result = new Map<string, Snooze[]>(items.map((i) => [i.id, []]));
	if (items.length === 0) return result;
	const rows = db
		.select()
		.from(scheduleEvents)
		.where(
			and(
				inArray(
					scheduleEvents.scheduleItemId,
					items.map((i) => i.id)
				),
				eq(scheduleEvents.kind, 'snooze')
			)
		)
		.all();
	for (const r of rows) {
		result.get(r.scheduleItemId)!.push({ date: r.date, days: r.snoozeDays, meter: r.snoozeMeter });
	}
	return result;
}

/**
 * Every schedule item on an asset with its due status, most urgent first.
 * Inactive items are included only when asked (the Schedule tab shows them, reminders do not).
 */
export function listScheduleWithDue(
	db: Db,
	assetId: string,
	today: string,
	options: { includeInactive?: boolean } = {}
): ScheduleItemWithDue[] {
	const items = db
		.select()
		.from(scheduleItems)
		.where(
			options.includeInactive
				? eq(scheduleItems.assetId, assetId)
				: and(eq(scheduleItems.assetId, assetId), eq(scheduleItems.active, true))
		)
		.orderBy(asc(scheduleItems.name))
		.all();
	const assetMeters = new Map(listMeters(db, assetId).map((m) => [m.id, m]));
	const completions = loadCompletions(db, items);
	const snoozes = loadSnoozes(db, items);

	// One usage rate per meter, from its readings.
	const rates = new Map<string, number | null>();
	for (const meter of assetMeters.values()) {
		const readings = db
			.select({ date: meterReadings.date, value: meterReadings.value })
			.from(meterReadings)
			.where(eq(meterReadings.meterId, meter.id))
			.all();
		rates.set(meter.id, dailyUsageRate(readings, today));
	}

	return items
		.map((item) => {
			const meter = item.meterId ? (assetMeters.get(item.meterId) ?? null) : null;
			let itemCompletions = completions.get(item.id) ?? [];
			let currentMeter = meter?.currentValue ?? null;
			let dailyRate = meter ? (rates.get(meter.id) ?? null) : null;
			// A component item counts the component's own use: every meter value becomes "use on
			// this component by that day", then the same due logic runs as for any other item.
			if (item.componentId && meter) {
				const componentId = item.componentId;
				const useAt = (date: string) => componentUseAt(db, componentId, meter.unit, date);
				itemCompletions = itemCompletions.map((c) => ({ ...c, meterValue: useAt(c.date) }));
				currentMeter = useAt(today);
				const installed = db
					.select({ status: components.status })
					.from(components)
					.where(eq(components.id, componentId))
					.get();
				// On the shelf it is not being used, so no date can be estimated.
				if (installed?.status !== 'installed') dailyRate = null;
			}
			const due = computeDue({
				rule: { ...item, meterUnit: meter?.unit ?? null },
				completions: itemCompletions,
				snoozes: snoozes.get(item.id) ?? [],
				currentMeter,
				dailyRate,
				today
			});
			return {
				item,
				due,
				meter: meter ? { id: meter.id, name: meter.name, unit: meter.unit } : null
			};
		})
		.sort((a, b) => compareUrgency(a.due, b.due));
}

/** The garage card's status: the asset's most urgent item, or null if nothing is scheduled. */
export function assetStatus(db: Db, assetId: string, today: string) {
	const top = listScheduleWithDue(db, assetId, today).find((x) => x.due.state !== 'done');
	return top ? { state: top.due.state, itemName: top.item.name } : null;
}

// ---------------------------------------------------------------- Starter schedule

export type StarterRow = {
	name: string;
	category: (typeof SCHEDULE_CATEGORIES)[number];
	/** Interval on the asset's distance meter or hours meter, already in that meter's unit. */
	meterInterval: number | null;
	meterUnit: MeterUnit | null;
	timeMonths: number | null;
	/** True when the item is measured in hours but the asset has no hours meter yet. */
	needsHoursMeter: boolean;
	partsSpec: string;
	notes: string;
};

/** The starter items for an asset, converted to its meters' units, for the user to review. */
export function starterOffer(
	type: AssetType,
	assetMeters: Meter[],
	template: TemplateItem[] = STARTER_TEMPLATES[type] ?? []
): StarterRow[] {
	const distanceMeter = assetMeters.find((m) => m.unit !== 'h');
	const hoursMeter = assetMeters.find((m) => m.unit === 'h');
	const rows: StarterRow[] = [];
	for (const t of template) {
		const hasDistance = Boolean(t.miles || t.km);
		if (hasDistance && !distanceMeter && !t.months) continue; // nothing to measure it on
		const byDistance = hasDistance && distanceMeter;
		// Use the template's own figure when it is in the meter's unit; otherwise a tidy conversion.
		const distance = !byDistance
			? null
			: distanceMeter.unit === 'km'
				? (t.km ?? milesToTidyKm(t.miles!))
				: (t.miles ?? kmToTidyMiles(t.km!));
		rows.push({
			name: t.name,
			category: t.category,
			meterInterval: byDistance ? distance : (t.hours ?? null),
			meterUnit: byDistance ? distanceMeter.unit : t.hours ? 'h' : null,
			timeMonths: t.months ?? null,
			needsHoursMeter: Boolean(t.hours) && !hoursMeter,
			partsSpec: t.partsSpec ?? '',
			notes: t.notes ?? ''
		});
	}
	return rows;
}

/**
 * Saves the starter rows the user kept. Counting starts today ("never / unknown") for all
 * of them; each item's last-done point can be edited afterwards. If a kept row needs an
 * hours meter and there is none, one called "Ride hours" (or "Engine hours") is added.
 */
export function applyStarter(
	db: Db,
	assetId: string,
	type: AssetType,
	rows: {
		name: string;
		category: StarterRow['category'];
		meterInterval: number | null;
		meterUnit: MeterUnit | null;
		timeMonths: number | null;
		partsSpec?: string;
		notes?: string;
	}[],
	options: { hoursMeterStart: number },
	today: string
): number {
	return db.transaction((tx) => {
		let assetMeters = listMeters(tx, assetId);
		if (rows.some((r) => r.meterUnit === 'h') && !assetMeters.some((m) => m.unit === 'h')) {
			const name = type === 'bicycle' || type === 'e-bike' ? 'Ride hours' : 'Engine hours';
			const meter = addMeter(tx, assetId, { name, unit: 'h' });
			addReading(tx, meter.id, {
				date: today,
				value: options.hoursMeterStart,
				note: 'Starting reading'
			});
			assetMeters = listMeters(tx, assetId);
		}
		for (const row of rows) {
			const meter = row.meterUnit
				? assetMeters.find((m) => (row.meterUnit === 'h' ? m.unit === 'h' : m.unit !== 'h'))
				: undefined;
			const inserted = tx
				.insert(scheduleItems)
				.values({
					assetId,
					name: row.name,
					category: row.category,
					meterId: meter?.id ?? null,
					meterInterval: meter ? row.meterInterval : null,
					timeInterval: row.timeMonths,
					timeUnit: 'months',
					baselineDate: today,
					baselineMeter: meter?.currentValue ?? null,
					partsSpec: row.partsSpec ?? '',
					notes: row.notes ?? ''
				})
				.returning()
				.get();
			indexScheduleItem(tx, inserted.id);
		}
		return rows.length;
	});
}

export function countScheduleItems(db: Db, assetId: string): number {
	return db
		.select({ id: scheduleItems.id })
		.from(scheduleItems)
		.where(eq(scheduleItems.assetId, assetId))
		.all().length;
}
