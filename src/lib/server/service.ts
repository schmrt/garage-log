// Service records: one visit or session, with meter readings and one or more line items.
// Saving one adds its readings; linked schedule items reset because due.ts reads this history.

import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { SERVICE_TYPES, type ServiceType } from '../schedule-types.ts';
import type { Db } from './db/index.ts';
import {
	meterReadings,
	meters,
	scheduleItems,
	serviceLineItems,
	serviceRecords
} from './db/schema.ts';
import type { FieldErrors } from './forms.ts';
import { field } from './forms.ts';
import { normalizeTags } from '../tags.ts';
import { removeFilesFor } from './attachments.ts';
import { expenseForServiceRecord, syncServiceCost } from './expenses.ts';
import { checkReading } from './meters.ts';
import { indexServiceRecord, removeFromIndex } from './search.ts';

export type ServiceRecord = typeof serviceRecords.$inferSelect;

export type ServiceInput = {
	date: string;
	performedBy: 'self' | 'shop';
	shopName: string;
	notes: string;
	tags: string;
	/** Total cost in cents, or null for none. Stored as the record's linked expense. */
	costCents: number | null;
	readings: { meterId: string; value: number }[];
	lines: { scheduleItemId: string | null; description: string; type: ServiceType; parts: string }[];
};

const headerSchema = z.object({
	date: field.date('Date'),
	performedBy: z.enum(['self', 'shop']),
	shopName: field.text(100),
	notes: field.text(5000),
	tags: field.text(400).transform(normalizeTags),
	cost: field.optionalMoneyCents('Cost')
});

/**
 * Reads the service form. The form has three parts:
 * - `done` checkboxes, one per schedule item (value = item ID), with `parts_<id>` and `type_<id>`;
 * - "other work" rows sent as repeated `otherDescription` / `otherType` / `otherParts` fields;
 * - one `reading_<meterId>` box per meter (blank means no reading).
 * Only meters and schedule items belonging to the asset are accepted.
 */
export function parseServiceForm(
	formData: FormData,
	assetMeters: { id: string }[],
	assetItems: { id: string; name: string }[],
	today: string
):
	| { ok: true; data: ServiceInput }
	| { ok: false; errors: FieldErrors; values: Record<string, string> } {
	const text = (name: string) => {
		const v = formData.get(name);
		return typeof v === 'string' ? v : '';
	};
	const values: Record<string, string> = {};
	for (const [k, v] of formData.entries()) if (typeof v === 'string') values[k] = v;

	const errors: FieldErrors = {};
	const header = headerSchema.safeParse({
		date: text('date'),
		performedBy: text('performedBy') || 'self',
		shopName: text('shopName'),
		notes: text('notes'),
		tags: text('tags'),
		cost: text('cost')
	});
	if (!header.success) {
		for (const issue of header.error.issues) errors[String(issue.path[0])] ??= issue.message;
	} else if (header.data.date > today) {
		errors.date = 'That date is in the future.';
	}

	const typeOf = (raw: string): ServiceType =>
		(SERVICE_TYPES as readonly string[]).includes(raw) ? (raw as ServiceType) : 'service';

	const lines: ServiceInput['lines'] = [];
	const doneIds = new Set(
		formData.getAll('done').filter((v): v is string => typeof v === 'string')
	);
	for (const item of assetItems) {
		if (!doneIds.has(item.id)) continue;
		lines.push({
			scheduleItemId: item.id,
			description: item.name,
			type: typeOf(text(`type_${item.id}`)),
			parts: text(`parts_${item.id}`).trim().slice(0, 500)
		});
	}
	const descs = formData.getAll('otherDescription');
	const types = formData.getAll('otherType');
	const parts = formData.getAll('otherParts');
	descs.forEach((d, i) => {
		const description = typeof d === 'string' ? d.trim() : '';
		if (!description) return;
		lines.push({
			scheduleItemId: null,
			description: description.slice(0, 200),
			type: typeOf(typeof types[i] === 'string' ? types[i] : ''),
			parts: (typeof parts[i] === 'string' ? parts[i] : '').trim().slice(0, 500)
		});
	});
	if (lines.length === 0)
		errors.lines = 'Tick at least one scheduled item or describe the work done.';

	const readings: ServiceInput['readings'] = [];
	for (const meter of assetMeters) {
		const raw = text(`reading_${meter.id}`).replace(/[,\s]/g, '');
		if (raw === '') continue;
		const value = Number(raw);
		if (!Number.isFinite(value) || value < 0) {
			errors[`reading_${meter.id}`] = 'Enter a number, or leave it blank.';
		} else {
			readings.push({ meterId: meter.id, value });
		}
	}

	if (Object.keys(errors).length > 0 || !header.success) return { ok: false, errors, values };
	const { cost, ...rest } = header.data;
	return { ok: true, data: { ...rest, costCents: cost ?? null, readings, lines } };
}

/** Inserts readings and line items for a record. Returns any "reading goes backwards" warnings. */
function writeDetails(db: Db, recordId: string, data: ServiceInput): string[] {
	const warnings: string[] = [];
	for (const r of data.readings) {
		const warning = checkReading(db, r.meterId, data.date, r.value);
		if (warning) warnings.push(warning);
		db.insert(meterReadings)
			.values({
				meterId: r.meterId,
				date: data.date,
				value: r.value,
				source: 'service',
				serviceRecordId: recordId
			})
			.run();
	}
	data.lines.forEach((line, position) => {
		db.insert(serviceLineItems)
			.values({ serviceRecordId: recordId, position, ...line })
			.run();
	});
	return warnings;
}

/** Creates a record with its readings, line items and (if a cost is given) its expense. */
export function createServiceRecord(db: Db, assetId: string, data: ServiceInput, currency = 'USD') {
	return db.transaction((tx) => {
		const record = tx
			.insert(serviceRecords)
			.values({
				assetId,
				date: data.date,
				performedBy: data.performedBy,
				shopName: data.shopName,
				notes: data.notes,
				tags: data.tags
			})
			.returning()
			.get();
		const warnings = writeDetails(tx, record.id, data);
		syncServiceCost(tx, record, data.lines, { amountCents: data.costCents, currency });
		indexServiceRecord(tx, record.id);
		return { record, warnings };
	});
}

/** Replaces a record's details, readings, line items and cost. The schedule recalculates on its own. */
export function updateServiceRecord(
	db: Db,
	assetId: string,
	recordId: string,
	data: ServiceInput,
	currency = 'USD'
) {
	return db.transaction((tx) => {
		const record = tx
			.update(serviceRecords)
			.set({
				date: data.date,
				performedBy: data.performedBy,
				shopName: data.shopName,
				notes: data.notes,
				tags: data.tags
			})
			.where(and(eq(serviceRecords.id, recordId), eq(serviceRecords.assetId, assetId)))
			.returning()
			.get();
		if (!record) return { warnings: [] };
		tx.delete(meterReadings).where(eq(meterReadings.serviceRecordId, recordId)).run();
		tx.delete(serviceLineItems).where(eq(serviceLineItems.serviceRecordId, recordId)).run();
		const warnings = writeDetails(tx, recordId, data);
		syncServiceCost(tx, record, data.lines, { amountCents: data.costCents, currency });
		indexServiceRecord(tx, recordId);
		return { warnings };
	});
}

/**
 * Deletes a record with its readings, line items, linked expense and files, only if it
 * belongs to the asset. Files are removed from disk; database rows go by cascade.
 */
export function deleteServiceRecord(
	db: Db,
	dataDir: string,
	assetId: string,
	recordId: string
): void {
	db.transaction((tx) => {
		const record = tx
			.select({ id: serviceRecords.id })
			.from(serviceRecords)
			.where(and(eq(serviceRecords.id, recordId), eq(serviceRecords.assetId, assetId)))
			.get();
		if (!record) return;
		const expense = expenseForServiceRecord(tx, record.id);
		if (expense) {
			removeFilesFor(tx, dataDir, { expenseId: expense.id });
			removeFromIndex(tx, 'expense', expense.id);
		}
		removeFilesFor(tx, dataDir, { serviceRecordId: record.id });
		tx.delete(meterReadings).where(eq(meterReadings.serviceRecordId, record.id)).run();
		tx.delete(serviceRecords).where(eq(serviceRecords.id, record.id)).run();
		removeFromIndex(tx, 'service', record.id);
	});
}

export function getServiceRecord(db: Db, assetId: string, recordId: string) {
	const record = db
		.select()
		.from(serviceRecords)
		.where(and(eq(serviceRecords.id, recordId), eq(serviceRecords.assetId, assetId)))
		.get();
	if (!record) return undefined;
	const lines = db
		.select()
		.from(serviceLineItems)
		.where(eq(serviceLineItems.serviceRecordId, record.id))
		.orderBy(asc(serviceLineItems.position))
		.all();
	const readings = db
		.select({
			meterId: meterReadings.meterId,
			value: meterReadings.value,
			meterName: meters.name,
			unit: meters.unit
		})
		.from(meterReadings)
		.innerJoin(meters, eq(meters.id, meterReadings.meterId))
		.where(eq(meterReadings.serviceRecordId, record.id))
		.all();
	return { record, lines, readings };
}

/** Service history, newest first, with each record's line items and primary reading. */
export function listServiceRecords(db: Db, assetId: string, limit = 500) {
	const records = db
		.select()
		.from(serviceRecords)
		.where(eq(serviceRecords.assetId, assetId))
		.orderBy(desc(serviceRecords.date), desc(serviceRecords.createdAt))
		.limit(limit)
		.all();
	if (records.length === 0) return [];
	const ids = records.map((r) => r.id);
	const lines = db
		.select()
		.from(serviceLineItems)
		.where(inArray(serviceLineItems.serviceRecordId, ids))
		.orderBy(asc(serviceLineItems.position))
		.all();
	const readings = db
		.select({
			recordId: meterReadings.serviceRecordId,
			value: meterReadings.value,
			unit: meters.unit,
			isPrimary: meters.isPrimary
		})
		.from(meterReadings)
		.innerJoin(meters, eq(meters.id, meterReadings.meterId))
		.where(inArray(meterReadings.serviceRecordId, ids))
		.all();
	return records.map((record) => ({
		record,
		lines: lines.filter((l) => l.serviceRecordId === record.id),
		reading:
			readings.find((r) => r.recordId === record.id && r.isPrimary) ??
			readings.find((r) => r.recordId === record.id) ??
			null
	}));
}

/** Schedule items that can be ticked on a service form (active ones, plus any already on the record). */
export function serviceFormItems(db: Db, assetId: string, alsoInclude: string[] = []) {
	const items = db
		.select({
			id: scheduleItems.id,
			name: scheduleItems.name,
			partsSpec: scheduleItems.partsSpec,
			active: scheduleItems.active
		})
		.from(scheduleItems)
		.where(eq(scheduleItems.assetId, assetId))
		.orderBy(asc(scheduleItems.name))
		.all();
	return items.filter((i) => i.active || alsoInclude.includes(i.id));
}

// ---------------------------------------------------------------- History filters

export type HistoryFilters = { from?: string; to?: string; type?: ServiceType; tag?: string };

export function historyFiltersFromUrl(url: URL): HistoryFilters {
	const p = url.searchParams;
	const date = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
	const type = p.get('type');
	return {
		from: date(p.get('from')),
		to: date(p.get('to')),
		type:
			type && (SERVICE_TYPES as readonly string[]).includes(type)
				? (type as ServiceType)
				: undefined,
		tag: normalizeTags(p.get('tag') ?? '').split(' ')[0] || undefined
	};
}

/** Narrows a history list by date range, kind of work (any line of that kind) and tag. */
export function filterHistory<T extends { record: ServiceRecord; lines: { type: string }[] }>(
	records: T[],
	f: HistoryFilters
): T[] {
	return records.filter(
		({ record, lines }) =>
			(!f.from || record.date >= f.from) &&
			(!f.to || record.date <= f.to) &&
			(!f.type || lines.some((l) => l.type === f.type)) &&
			(!f.tag || record.tags.split(' ').includes(f.tag))
	);
}
