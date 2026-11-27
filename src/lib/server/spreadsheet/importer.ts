// Spreadsheet import: read an .xlsx or .csv, map its columns to fields, check every row
// (ready / already present / invalid with a reason), import with a batch ID, and undo a batch.

import fs from 'node:fs';
import { and, eq, isNull } from 'drizzle-orm';
import { unzipSync } from 'fflate';
import readExcelFile from 'read-excel-file/node';
import { listGarage } from '../assets.ts';
import { removeFilesFor } from '../attachments.ts';
import type { Db } from '../db/index.ts';
import {
	assets,
	expenses,
	fuelEntries,
	meterReadings,
	scheduleItems,
	serviceRecords,
	spreadsheetImports
} from '../db/schema.ts';
import { UserError } from '../errors.ts';
import { createExpense, expenseSchema, listExpenses } from '../expenses.ts';
import { addReading, listMeters } from '../meters.ts';
import { createFuelEntry, deleteFuelEntry } from '../fuel.ts';
import type { VolumeUnit } from '../../fuel.ts';
import { rebuildSearchIndex } from '../search.ts';
import { createServiceRecord, deleteServiceRecord, listServiceRecords } from '../service.ts';
import { getSetting, setSetting } from '../settings.ts';
import { CATEGORY_FOR_TYPE, SERVICE_TYPES, type ServiceType } from '../../schedule-types.ts';
import {
	cellText,
	detectDateOrder,
	isBlankRow,
	parseCsv,
	parseDate,
	parseMoneyCents,
	parseNumber,
	type Cell,
	type DateOrder
} from './values.ts';

export type Kind = 'service' | 'expense' | 'reading' | 'fuel';

/** The fields each kind of import can fill, with the header words that suggest them. */
export const FIELDS: Record<
	Kind,
	{ key: string; label: string; required?: boolean; words: string[] }[]
> = {
	service: [
		{ key: 'date', label: 'Date', required: true, words: ['date', 'day', 'when', 'service date'] },
		{ key: 'vehicle', label: 'Vehicle', words: ['vehicle', 'car', 'bike', 'asset', 'truck'] },
		{
			key: 'reading',
			label: 'Mileage / hours',
			words: ['odometer', 'mileage', 'miles', 'km', 'odo', 'reading', 'hours', 'meter']
		},
		{
			key: 'description',
			label: 'Work done',
			required: true,
			words: ['description', 'service', 'work', 'task', 'item', 'job', 'what']
		},
		{ key: 'cost', label: 'Cost', words: ['cost', 'price', 'total', 'amount', 'paid'] },
		{
			key: 'shop',
			label: 'Shop',
			words: ['shop', 'vendor', 'garage', 'mechanic', 'where', 'done by']
		},
		{ key: 'parts', label: 'Parts', words: ['parts', 'part', 'part number', 'parts used'] },
		{ key: 'type', label: 'Kind (service/repair/upgrade)', words: ['type', 'kind'] },
		{ key: 'notes', label: 'Notes', words: ['notes', 'note', 'comments', 'comment', 'memo'] }
	],
	expense: [
		{ key: 'date', label: 'Date', required: true, words: ['date', 'day', 'when'] },
		{ key: 'vehicle', label: 'Vehicle', words: ['vehicle', 'car', 'bike', 'asset', 'truck'] },
		{
			key: 'amount',
			label: 'Amount',
			required: true,
			words: ['amount', 'cost', 'price', 'total', 'paid']
		},
		{ key: 'category', label: 'Category', words: ['category', 'type', 'kind'] },
		{
			key: 'vendor',
			label: 'Vendor',
			words: ['vendor', 'shop', 'store', 'payee', 'merchant', 'where']
		},
		{ key: 'note', label: 'Note', words: ['note', 'notes', 'memo', 'description', 'details'] }
	],
	reading: [
		{ key: 'date', label: 'Date', required: true, words: ['date', 'day', 'when'] },
		{ key: 'vehicle', label: 'Vehicle', words: ['vehicle', 'car', 'bike', 'asset', 'truck'] },
		{
			key: 'reading',
			label: 'Mileage / hours',
			required: true,
			words: ['odometer', 'mileage', 'miles', 'km', 'odo', 'reading', 'hours', 'meter']
		}
	],
	fuel: [
		{ key: 'date', label: 'Date', required: true, words: ['date', 'day', 'when'] },
		{ key: 'vehicle', label: 'Vehicle', words: ['vehicle', 'car', 'bike', 'asset', 'truck'] },
		{
			key: 'reading',
			label: 'Odometer',
			required: true,
			words: ['odometer', 'mileage', 'miles', 'km', 'odo', 'reading']
		},
		{
			key: 'volume',
			label: 'Fuel amount',
			required: true,
			words: ['gallons', 'gal', 'litres', 'liters', 'volume', 'fuel', 'quantity', 'qty']
		},
		{ key: 'cost', label: 'Total price', words: ['cost', 'price', 'total', 'paid', 'amount'] },
		{ key: 'full', label: 'Full tank (yes/no)', words: ['full', 'full tank', 'filled', 'fill'] },
		{ key: 'shop', label: 'Station', words: ['station', 'vendor', 'where', 'shop', 'brand'] },
		{ key: 'notes', label: 'Note', words: ['note', 'notes', 'memo', 'comment'] }
	]
};

/** "no", "n", "false", "0" or "partial" mean a partial fill; anything else (or blank) is full. */
function isFullTank(cell: Cell): boolean {
	return !/^(no|n|false|0|partial|part)$/i.test(cellText(cell));
}

export type Sheet = { name: string; rows: Cell[][] };

/** Reads every sheet of an .xlsx or a .csv. Cell values only: formulas give their saved results. */
export async function readSpreadsheet(fileName: string, bytes: Buffer): Promise<Sheet[]> {
	const lower = fileName.toLowerCase();
	if (lower.endsWith('.xlsm') || lower.endsWith('.xlsb') || lower.endsWith('.xls')) {
		throw new UserError('Save the file as .xlsx (without macros) or .csv and try again.', 'file');
	}
	if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
		return [{ name: 'CSV', rows: parseCsv(bytes.toString('utf8')) }];
	}
	// An .xlsx is a zip; refuse one that carries macros even if it was renamed.
	let entries: string[];
	try {
		entries = Object.keys(
			unzipSync(new Uint8Array(bytes), {
				filter: (f) => f.name.endsWith('.bin') || f.name === '[Content_Types].xml'
			})
		);
	} catch {
		throw new UserError('That file could not be read. Use an .xlsx or .csv file.', 'file');
	}
	if (entries.some((name) => /vbaProject\.bin$/i.test(name))) {
		throw new UserError(
			'That workbook contains macros. Save it as a plain .xlsx or .csv first.',
			'file'
		);
	}
	try {
		const sheets = await readExcelFile(bytes);
		return sheets.map((s) => ({ name: s.sheet, rows: s.data }));
	} catch {
		throw new UserError('That file could not be read. Use an .xlsx or .csv file.', 'file');
	}
}

const normalize = (s: string) =>
	s
		.toLowerCase()
		.replace(/[^a-z0-9 ]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** Guesses which column feeds each field: first the user's remembered choices, then header words. */
export function guessMapping(
	kind: Kind,
	headers: string[],
	remembered: Record<string, string> = {}
): Record<string, number | null> {
	const mapping: Record<string, number | null> = {};
	const used = new Set<number>();
	const norm = headers.map((h) => normalize(String(h ?? '')));
	for (const field of FIELDS[kind]) {
		let index = norm.findIndex((h, i) => !used.has(i) && remembered[h] === field.key);
		if (index < 0) index = norm.findIndex((h, i) => !used.has(i) && field.words.includes(h));
		if (index < 0)
			index = norm.findIndex(
				(h, i) =>
					!used.has(i) && field.words.some((w) => h.split(' ').includes(w) || h.startsWith(w))
			);
		mapping[field.key] = index >= 0 ? index : null;
		if (index >= 0) used.add(index);
	}
	return mapping;
}

const MAP_KEY = (userId: string, kind: Kind) => `sheet-mapping:${userId}:${kind}`;

export function rememberedMapping(db: Db, userId: string, kind: Kind): Record<string, string> {
	const raw = getSetting(db, MAP_KEY(userId, kind));
	return raw ? (JSON.parse(raw) as Record<string, string>) : {};
}

/** Remembers which header went to which field, so the next file from the same sheet maps itself. */
export function rememberMapping(
	db: Db,
	userId: string,
	kind: Kind,
	headers: string[],
	mapping: Record<string, number | null>
) {
	const saved = rememberedMapping(db, userId, kind);
	for (const [field, index] of Object.entries(mapping)) {
		if (index != null && headers[index]) saved[normalize(String(headers[index]))] = field;
	}
	setSetting(db, MAP_KEY(userId, kind), JSON.stringify(saved));
}

export type Settings = {
	kind: Kind;
	sheet: number;
	/** 1-based row number of the header row. */
	headerRow: number;
	mapping: Record<string, number | null>;
	/** The asset every row goes to, when the file has no vehicle column. */
	assetId: string | null;
	dateOrder: DateOrder | null;
	matchSchedule: boolean;
};

export type CheckedRow = {
	/** 1-based row number in the sheet, as the user sees it in Excel. */
	line: number;
	status: 'ready' | 'duplicate' | 'invalid';
	reason?: string;
	cells: Cell[];
	value?: {
		assetId: string;
		date: string;
		reading: number | null;
		description: string;
		amountCents: number | null;
		shop: string;
		parts: string;
		type: ServiceType;
		notes: string;
		category: string;
		scheduleItemId: string | null;
		volume: number | null;
		fullTank: boolean;
		meterId: string | null;
	};
};

export type Preview = {
	headers: string[];
	rows: CheckedRow[];
	needsDateOrder: boolean;
	counts: { ready: number; duplicate: number; invalid: number };
};

/** Assets the user can import into: their own and ones shared with them as editor. */
function editableAssets(db: Db, userId: string) {
	return [
		...listGarage(db, userId, { show: 'active' }),
		...listGarage(db, userId, { show: 'inactive' })
	]
		.filter((c) => c.role === 'owner' || c.role === 'editor')
		.map((c) => c.asset);
}

/** Checks every row without writing anything. The preview shows exactly what import would do. */
export function checkRows(db: Db, userId: string, sheet: Sheet, s: Settings): Preview {
	const headers = (sheet.rows[s.headerRow - 1] ?? []).map(cellText);
	const body = sheet.rows.slice(s.headerRow);
	const col = (row: Cell[], key: string) => {
		const index = s.mapping[key];
		return index == null ? null : row[index];
	};
	const assets = editableAssets(db, userId);
	const byName = new Map(assets.map((a) => [a.name.trim().toLowerCase(), a]));

	const detected = s.mapping.date == null ? null : detectDateOrder(body.map((r) => col(r, 'date')));
	const order = s.dateOrder ?? (detected === 'conflict' ? null : detected);
	let needsDateOrder = false;

	// What is already here, for spotting duplicates (and repeats within the file itself).
	const seen = new Set<string>();
	const existingKeys = (assetId: string): Set<string> => {
		const keys = new Set<string>();
		if (s.kind === 'service') {
			for (const r of listServiceRecords(db, assetId)) {
				const cost =
					db.select().from(expenses).where(eq(expenses.serviceRecordId, r.record.id)).get()
						?.amountCents ?? null;
				for (const l of r.lines)
					keys.add(`${assetId}|${r.record.date}|${l.description.toLowerCase()}|${cost}`);
			}
		} else if (s.kind === 'expense') {
			for (const e of listExpenses(db, [assetId]))
				keys.add(
					`${assetId}|${e.date}|${e.amountCents}|${(e.vendor || e.note || e.category).toLowerCase()}`
				);
		} else if (s.kind === 'fuel') {
			for (const f of db.select().from(fuelEntries).where(eq(fuelEntries.assetId, assetId)).all())
				keys.add(`${assetId}|${f.date}|${f.odometer}|${f.volume}`);
		} else {
			const meter = listMeters(db, assetId)[0];
			if (meter) {
				for (const r of db
					.select()
					.from(meterReadings)
					.where(eq(meterReadings.meterId, meter.id))
					.all())
					keys.add(`${assetId}|${r.date}|${r.value}`);
			}
		}
		return keys;
	};
	const existingCache = new Map<string, Set<string>>();

	const rows: CheckedRow[] = [];
	body.forEach((cells, i) => {
		const line = s.headerRow + i + 1;
		if (isBlankRow(cells)) return;
		const invalid = (reason: string) => rows.push({ line, status: 'invalid', reason, cells });

		// Which asset?
		let assetId = s.assetId;
		if (s.mapping.vehicle != null) {
			const name = cellText(col(cells, 'vehicle')).toLowerCase();
			const asset = byName.get(name);
			if (!asset)
				return invalid(
					name
						? `No vehicle called "${cellText(col(cells, 'vehicle'))}" that you can edit`
						: 'Vehicle is empty'
				);
			assetId = asset.id;
		}
		if (!assetId) return invalid('Choose a vehicle for these rows');

		const date = parseDate(col(cells, 'date'), order);
		if ('ambiguous' in date) {
			needsDateOrder = true;
			return invalid('Is this day/month or month/day? Choose below.');
		}
		if ('error' in date) return invalid(date.error);

		const readingCell = col(cells, 'reading');
		const reading =
			readingCell == null || cellText(readingCell) === '' ? null : parseNumber(readingCell);
		if (readingCell != null && cellText(readingCell) !== '' && (reading == null || reading < 0)) {
			return invalid(`"${cellText(readingCell)}" is not a mileage`);
		}

		const description = cellText(col(cells, 'description')).slice(0, 200);
		const moneyCell = s.kind === 'expense' ? col(cells, 'amount') : col(cells, 'cost');
		const amountCents =
			moneyCell == null || cellText(moneyCell) === '' ? null : parseMoneyCents(moneyCell);
		if (
			moneyCell != null &&
			cellText(moneyCell) !== '' &&
			(amountCents == null || amountCents < 0)
		) {
			return invalid(`"${cellText(moneyCell)}" is not an amount`);
		}
		const rawType = cellText(col(cells, 'type')).toLowerCase();
		const type: ServiceType = (SERVICE_TYPES as readonly string[]).includes(rawType)
			? (rawType as ServiceType)
			: 'service';

		if (s.kind === 'service' && !description) return invalid('Work done is empty');
		if (s.kind === 'expense' && amountCents == null) return invalid('Amount is empty');
		if (s.kind === 'reading' && reading == null) return invalid('Mileage is empty');
		if (s.kind === 'fuel' && reading == null) return invalid('Odometer is empty');

		let volume: number | null = null;
		let meterId: string | null = null;
		if (s.kind === 'fuel') {
			const volumeCell = col(cells, 'volume');
			volume = parseNumber(volumeCell);
			if (volume == null || volume <= 0)
				return invalid(
					cellText(volumeCell)
						? `"${cellText(volumeCell)}" is not a fuel amount`
						: 'Fuel amount is empty'
				);
			// Fill-ups go on the distance meter, never an hours meter.
			meterId = listMeters(db, assetId).find((m) => m.unit !== 'h')?.id ?? null;
			if (!meterId) return invalid('This vehicle has no mileage meter');
		}

		const vendor = cellText(col(cells, s.kind === 'expense' ? 'vendor' : 'shop')).slice(0, 100);
		const note = cellText(col(cells, s.kind === 'expense' ? 'note' : 'notes')).slice(0, 1000);
		const category =
			cellText(col(cells, 'category')).slice(0, 40) ||
			(s.kind === 'expense' ? 'Other' : CATEGORY_FOR_TYPE[type]);

		// Optionally link the line to a schedule item with the same name, so its "last done" comes from this history.
		let scheduleItemId: string | null = null;
		if (s.kind === 'service' && s.matchSchedule) {
			const items = db.select().from(scheduleItems).where(eq(scheduleItems.assetId, assetId)).all();
			const d = description.toLowerCase();
			scheduleItemId =
				items.find((it) => it.name.toLowerCase() === d)?.id ??
				items.find((it) => d.includes(it.name.toLowerCase()) || it.name.toLowerCase().includes(d))
					?.id ??
				null;
		}

		const key =
			s.kind === 'service'
				? `${assetId}|${date.ok}|${description.toLowerCase()}|${amountCents}`
				: s.kind === 'expense'
					? `${assetId}|${date.ok}|${amountCents}|${(vendor || note || category).toLowerCase()}`
					: s.kind === 'fuel'
						? `${assetId}|${date.ok}|${reading}|${volume}`
						: `${assetId}|${date.ok}|${reading}`;
		if (!existingCache.has(assetId)) existingCache.set(assetId, existingKeys(assetId));
		const duplicate = existingCache.get(assetId)!.has(key) || seen.has(key);
		seen.add(key);
		rows.push({
			line,
			status: duplicate ? 'duplicate' : 'ready',
			reason: duplicate ? 'Already here' : undefined,
			cells,
			value: {
				assetId,
				date: date.ok,
				reading,
				description,
				amountCents,
				shop: vendor,
				parts: cellText(col(cells, 'parts')).slice(0, 500),
				type,
				notes: note,
				category,
				scheduleItemId,
				volume,
				fullTank: isFullTank(col(cells, 'full')),
				meterId
			}
		});
	});

	const counts = { ready: 0, duplicate: 0, invalid: 0 };
	for (const r of rows) counts[r.status]++;
	return { headers, rows, needsDateOrder, counts };
}

/** Imports the ready rows, all tagged with one batch ID. Returns how many were imported. */
export function importRows(
	db: Db,
	userId: string,
	currency: string,
	fileName: string,
	kind: Kind,
	preview: Preview,
	volumeUnit: VolumeUnit = 'gal_us'
): { batchId: string; count: number } {
	const ready = preview.rows.filter((r) => r.status === 'ready' && r.value);
	if (ready.length === 0) throw new UserError('No rows are ready to import.');
	const result = db.transaction((tx) => {
		const batch = tx
			.insert(spreadsheetImports)
			.values({ userId, fileName, kind, rowCount: ready.length })
			.returning()
			.get();
		for (const { value: v } of ready) {
			const meter = listMeters(tx, v!.assetId)[0];
			if (kind === 'service') {
				const { record } = createServiceRecord(
					tx,
					v!.assetId,
					{
						date: v!.date,
						performedBy: v!.shop ? 'shop' : 'self',
						shopName: v!.shop,
						notes: v!.notes,
						tags: '',
						costCents: v!.amountCents,
						readings: v!.reading != null && meter ? [{ meterId: meter.id, value: v!.reading }] : [],
						lines: [
							{
								scheduleItemId: v!.scheduleItemId,
								description: v!.description,
								type: v!.type,
								parts: v!.parts
							}
						]
					},
					currency
				);
				tx.update(serviceRecords)
					.set({ importBatchId: batch.id })
					.where(eq(serviceRecords.id, record.id))
					.run();
				tx.update(expenses)
					.set({ importBatchId: batch.id })
					.where(eq(expenses.serviceRecordId, record.id))
					.run();
			} else if (kind === 'expense') {
				const e = createExpense(
					tx,
					v!.assetId,
					userId,
					currency,
					expenseSchema.parse({
						date: v!.date,
						category: v!.category,
						amountCents: String(v!.amountCents! / 100),
						vendor: v!.shop,
						note: v!.notes,
						type: '',
						tags: ''
					})
				);
				tx.update(expenses).set({ importBatchId: batch.id }).where(eq(expenses.id, e.id)).run();
			} else if (kind === 'fuel') {
				createFuelEntry(
					tx,
					v!.assetId,
					currency,
					{
						date: v!.date,
						meterId: v!.meterId!,
						odometer: v!.reading!,
						volume: v!.volume!,
						volumeUnit,
						totalCents: v!.amountCents ?? undefined,
						fullTank: v!.fullTank,
						missedPrevious: false,
						vendor: v!.shop,
						note: v!.notes
					},
					batch.id
				);
				// Imported fill-ups should be visible, so switch the vehicle's Fuel tab on.
				tx.update(assets).set({ fuelEnabled: true }).where(eq(assets.id, v!.assetId)).run();
			} else if (meter) {
				const { reading } = addReading(tx, meter.id, {
					date: v!.date,
					value: v!.reading!,
					note: 'Imported'
				});
				tx.update(meterReadings)
					.set({ importBatchId: batch.id })
					.where(eq(meterReadings.id, reading.id))
					.run();
			}
		}
		return { batchId: batch.id, count: ready.length };
	});
	rebuildSearchIndex(db);
	return result;
}

export function listImports(db: Db, userId: string) {
	return db
		.select()
		.from(spreadsheetImports)
		.where(eq(spreadsheetImports.userId, userId))
		.all()
		.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

/** Removes everything one import created. Records edited since then are removed too. */
export function undoImport(db: Db, dataDir: string, userId: string, batchId: string): number {
	const batch = db
		.select()
		.from(spreadsheetImports)
		.where(
			and(
				eq(spreadsheetImports.id, batchId),
				eq(spreadsheetImports.userId, userId),
				isNull(spreadsheetImports.undoneAt)
			)
		)
		.get();
	if (!batch) throw new UserError('That import was not found or was already undone.');
	let removed = 0;
	db.transaction((tx) => {
		// Fill-ups first: deleting one also deletes its reading and expense.
		for (const f of tx
			.select()
			.from(fuelEntries)
			.where(eq(fuelEntries.importBatchId, batchId))
			.all()) {
			deleteFuelEntry(tx, dataDir, f.assetId, f.id);
			removed++;
		}
		for (const r of tx
			.select()
			.from(serviceRecords)
			.where(eq(serviceRecords.importBatchId, batchId))
			.all()) {
			deleteServiceRecord(tx, dataDir, r.assetId, r.id);
			removed++;
		}
		for (const e of tx.select().from(expenses).where(eq(expenses.importBatchId, batchId)).all()) {
			removeFilesFor(tx, dataDir, { expenseId: e.id });
			tx.delete(expenses).where(eq(expenses.id, e.id)).run();
			removed++;
		}
		removed += tx
			.delete(meterReadings)
			.where(eq(meterReadings.importBatchId, batchId))
			.run().changes;
		tx.update(spreadsheetImports)
			.set({ undoneAt: new Date().toISOString() })
			.where(eq(spreadsheetImports.id, batchId))
			.run();
	});
	rebuildSearchIndex(db);
	return removed;
}

/** A CSV template for each kind, with the expected columns and one example row. */
export function templateCsv(kind: Kind): string {
	const example: Record<Kind, string[]> = {
		service: [
			'2025-03-04',
			'Blue Civic',
			'48250',
			'Oil change',
			'89.99',
			'Corner Garage',
			'0W-20, filter 04152',
			'service',
			''
		],
		expense: ['2025-03-04', 'Blue Civic', '612.00', 'Insurance', 'State Farm', '6 months'],
		reading: ['2025-03-04', 'Blue Civic', '48250'],
		fuel: ['2025-03-04', 'Blue Civic', '48250', '11.8', '45.20', 'yes', 'Shell', '']
	};
	const header = FIELDS[kind].map((f) => f.label.replace(/ \(.*\)$/, ''));
	return (
		'﻿' +
		[header, example[kind]]
			.map((r) => r.map((c) => (/[",]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(','))
			.join('\r\n') +
		'\r\n'
	);
}

/** Reads an upload from the temporary folder. */
export async function loadUpload(file: string, fileName: string): Promise<Sheet[]> {
	return readSpreadsheet(fileName, fs.readFileSync(file));
}
