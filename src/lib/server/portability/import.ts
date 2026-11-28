// Reads an export zip, checks every record, plans what would change (the preview), and applies
// it in one transaction. A failure leaves the database untouched and names the bad record.

import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { strFromU8, Unzip, UnzipInflate } from 'fflate';
import { listGarage, setGarageOrder } from '../assets.ts';
import type { Db } from '../db/index.ts';
import { assetUploadDir } from '../files.ts';
import { newId } from '../ids.ts';
import { rebuildSearchIndex } from '../search.ts';
import {
	FORMAT_NAME,
	ROW_SCHEMAS,
	TABLES,
	upgradeData,
	type ExportData,
	type Manifest,
	type Row,
	type TableKey
} from './format.ts';

export class ImportError extends Error {}

/** Which table each foreign-key column points at, for checking and for "import as a copy". */
const REFERENCES: Partial<Record<TableKey, Record<string, TableKey>>> = {
	assets: { ownerId: 'users' },
	meters: { assetId: 'assets' },
	components: { assetId: 'assets' },
	serviceRecords: { assetId: 'assets' },
	fuelEntries: { assetId: 'assets', meterId: 'meters' },
	meterReadings: {
		meterId: 'meters',
		serviceRecordId: 'serviceRecords',
		fuelEntryId: 'fuelEntries'
	},
	scheduleItems: { assetId: 'assets', meterId: 'meters', componentId: 'components' },
	scheduleEvents: { scheduleItemId: 'scheduleItems' },
	serviceLineItems: {
		serviceRecordId: 'serviceRecords',
		scheduleItemId: 'scheduleItems',
		componentId: 'components'
	},
	componentInstallations: {
		componentId: 'components',
		assetId: 'assets',
		distanceMeterId: 'meters',
		hoursMeterId: 'meters'
	},
	specGroups: { assetId: 'assets' },
	specEntries: { groupId: 'specGroups' },
	scheduleItemSpecs: { scheduleItemId: 'scheduleItems', specEntryId: 'specEntries' },
	boardColumns: { assetId: 'assets' },
	projectCards: {
		assetId: 'assets',
		columnId: 'boardColumns',
		scheduleItemId: 'scheduleItems',
		serviceRecordId: 'serviceRecords'
	},
	cardChecklistItems: { cardId: 'projectCards' },
	cardParts: { cardId: 'projectCards' },
	cardLinks: { cardId: 'projectCards' },
	inspections: { assetId: 'assets' },
	inspectionResults: { inspectionId: 'inspections', projectCardId: 'projectCards' },
	expenseRules: { assetId: 'assets' },
	expenses: {
		assetId: 'assets',
		serviceRecordId: 'serviceRecords',
		fuelEntryId: 'fuelEntries',
		expenseRuleId: 'expenseRules'
	},
	attachments: {
		assetId: 'assets',
		serviceRecordId: 'serviceRecords',
		expenseId: 'expenses',
		projectCardId: 'projectCards',
		inspectionResultId: 'inspectionResults'
	},
	expenseCategories: { userId: 'users' },
	scheduleTemplates: { userId: 'users' },
	inspectionTemplates: { userId: 'users' },
	assetShares: { assetId: 'assets', userId: 'users' },
	garagePositions: { userId: 'users', assetId: 'assets' },
	notificationChannels: { userId: 'users' },
	notificationRoutes: { userId: 'users', assetId: 'assets', channelId: 'notificationChannels' }
};

/** Columns that point at users; outside a full restore they become the importing user. */
const USER_COLUMNS = new Set(['ownerId', 'userId']);

/** Reads only manifest.json and data.json from a zip on disk (files are skipped for now). */
export async function readExport(
	zipPath: string
): Promise<{ manifest: Manifest; data: ExportData }> {
	const json = new Map<string, string>();
	await streamZip(zipPath, (name) =>
		name === 'manifest.json' || name === 'data.json'
			? (bytes) => json.set(name, strFromU8(bytes))
			: null
	);
	const manifestText = json.get('manifest.json');
	const dataText = json.get('data.json');
	if (!manifestText || !dataText)
		throw new ImportError(
			'This is not a Garage Log export (manifest.json or data.json is missing).'
		);

	let manifest: Manifest;
	let raw: ExportData;
	try {
		manifest = JSON.parse(manifestText) as Manifest;
		raw = JSON.parse(dataText) as ExportData;
	} catch {
		throw new ImportError('The export is damaged: its JSON could not be read.');
	}
	if (manifest.format !== FORMAT_NAME || typeof manifest.formatVersion !== 'number') {
		throw new ImportError('This is not a Garage Log export.');
	}
	const data = upgradeData(raw, manifest.formatVersion);

	// Check every row against the schema; stop at the first problem and say exactly where.
	for (const { key } of TABLES) {
		const rows = data[key];
		if (rows === undefined) continue;
		if (!Array.isArray(rows)) throw new ImportError(`"${key}" should be a list.`);
		rows.forEach((row, i) => {
			const result = ROW_SCHEMAS[key].safeParse(row);
			if (!result.success || typeof row.id !== 'string' || typeof row.updatedAt !== 'string') {
				const issue = result.success
					? { path: ['id'], message: 'missing' }
					: result.error.issues[0];
				throw new ImportError(
					`Invalid record: ${key} #${i + 1} (id ${String(row?.id)}), field "${issue.path.join('.')}": ${issue.message}`
				);
			}
		});
	}
	return { manifest, data };
}

/**
 * Streams a zip from disk. `want(name)` returns a handler to receive that entry's bytes,
 * or null to skip it. Entries are handled one at a time, so memory stays small.
 */
export async function streamZip(
	zipPath: string,
	want: (name: string) => ((bytes: Uint8Array) => void) | null
): Promise<void> {
	await new Promise<void>((resolve, reject) => {
		const unzip = new Unzip((file) => {
			const handler = want(file.name);
			if (!handler) return; // not started: fflate skips its data
			const parts: Uint8Array[] = [];
			file.ondata = (err, chunk, final) => {
				if (err) return reject(err);
				parts.push(chunk);
				if (final) handler(Buffer.concat(parts));
			};
			file.start();
		});
		unzip.register(UnzipInflate);
		const stream = fs.createReadStream(zipPath, { highWaterMark: 1024 * 1024 });
		stream.on('data', (chunk) => {
			try {
				unzip.push(new Uint8Array(chunk as Buffer), false);
			} catch (e) {
				stream.destroy();
				reject(
					new ImportError(
						`The zip file is damaged (${e instanceof Error ? e.message : 'unreadable'}).`
					)
				);
			}
		});
		stream.on('end', () => {
			try {
				unzip.push(new Uint8Array(0), true);
				resolve();
			} catch (e) {
				reject(
					new ImportError(
						`The zip file is damaged (${e instanceof Error ? e.message : 'unreadable'}).`
					)
				);
			}
		});
		stream.on('error', reject);
	});
}

export type ImportMode = 'merge' | 'copy' | 'restore';
export type TableCounts = { new: number; update: number; unchanged: number };

export type ImportPlan = {
	mode: ImportMode;
	counts: Partial<Record<TableKey, TableCounts>>;
	/** Rows to write, already with new IDs (copy) and the importer as owner (merge/copy). */
	writes: { key: TableKey; row: Row; action: 'insert' | 'update' }[];
	/** Zip folder of each asset → its folder name here (a new ID in copy mode). */
	files: Map<string, string>;
	/** Old ID → new ID, in copy mode; used to rename attachment files. */
	idMap: Map<string, string>;
	newAssetIds: string[];
};

/**
 * Works out what an import would do, without changing anything. The preview page shows the
 * counts; applyImport() then writes exactly this plan.
 */
export function planImport(
	db: Db,
	data: ExportData,
	options: { mode: ImportMode; userId: string | null }
): ImportPlan {
	const { mode } = options;
	if (mode !== 'restore' && !options.userId)
		throw new ImportError('Only a full restore can run without a user.');
	const keys = TABLES.filter((t) => mode === 'restore' || !t.instanceOnly).map((t) => t.key);

	// Copy mode gives every record a fresh ID, so nothing can collide with what is already here.
	const idMap = new Map<string, string>();
	if (mode === 'copy')
		for (const key of keys) for (const row of data[key] ?? []) idMap.set(row.id, newId());
	const mapId = (id: unknown) => (typeof id === 'string' ? (idMap.get(id) ?? id) : id);

	const incoming = new Map<TableKey, Row[]>();
	for (const key of keys) {
		const rows = (data[key] ?? []).map((original) => {
			const row: Row = { ...original, id: mapId(original.id) as string };
			for (const column of Object.keys(REFERENCES[key] ?? {})) {
				row[column] =
					mode !== 'restore' && USER_COLUMNS.has(column) ? options.userId : mapId(row[column]);
			}
			return row;
		});
		incoming.set(key, rows);
	}

	const tableOf = (key: TableKey) => TABLES.find((t) => t.key === key)!.table;
	const existing = (key: TableKey, id: string) =>
		db
			.select()
			.from(tableOf(key))
			.where(eq((tableOf(key) as unknown as { id: never }).id, id as never))
			.get() as Row | undefined;

	// Outside a full restore, never touch an asset someone else owns on this instance.
	if (mode !== 'restore') {
		for (const row of incoming.get('assets') ?? []) {
			const found = existing('assets', row.id);
			if (found && found.ownerId !== options.userId) {
				throw new ImportError(
					`"${String(row.name)}" already exists here and belongs to someone else. Use "Import as a copy" instead.`
				);
			}
		}
	}

	// Every reference must point at something in the import or already here.
	const present = (key: TableKey, id: string) =>
		(incoming.get(key) ?? []).some((r) => r.id === id) || Boolean(existing(key, id));
	for (const key of keys) {
		for (const row of incoming.get(key) ?? []) {
			for (const [column, target] of Object.entries(REFERENCES[key] ?? {})) {
				const value = row[column];
				if (typeof value === 'string' && !present(target, value)) {
					throw new ImportError(
						`Invalid record: ${key} ${row.id} refers to a missing ${target} (${value}).`
					);
				}
			}
		}
	}

	const writes: ImportPlan['writes'] = [];
	const counts: ImportPlan['counts'] = {};
	for (const key of keys) {
		const c: TableCounts = { new: 0, update: 0, unchanged: 0 };
		for (const row of incoming.get(key) ?? []) {
			const found = existing(key, row.id);
			if (!found) {
				writes.push({ key, row, action: 'insert' });
				c.new++;
			} else if (found.updatedAt < row.updatedAt) {
				// The newer copy wins; an older or identical one is left alone.
				writes.push({ key, row, action: 'update' });
				c.update++;
			} else {
				c.unchanged++;
			}
		}
		if (c.new + c.update + c.unchanged > 0) counts[key] = c;
	}

	// Files follow their asset; in copy mode attachment files take their new IDs.
	const files = new Map<string, string>();
	for (const original of data.assets ?? []) {
		const newAssetId = mapId(original.id) as string;
		files.set(`files/assets/${original.id}/`, `${newAssetId}/`);
	}
	return {
		mode,
		counts,
		writes,
		files,
		idMap,
		newAssetIds: writes
			.filter((w) => w.key === 'assets' && w.action === 'insert')
			.map((w) => w.row.id)
	};
}

/** Where a file from the zip goes on disk, or null to skip it. */
function targetFor(
	plan: ImportPlan,
	idMap: Map<string, string>,
	zipPath: string,
	dataDir: string
): string | null {
	const m = /^files\/assets\/([^/]+)\/(.+)$/.exec(zipPath);
	if (!m) return null;
	const [, assetId, rest] = m;
	const prefix = plan.files.get(`files/assets/${assetId}/`);
	if (!prefix) return null;
	if (rest.includes('..') || path.isAbsolute(rest)) return null; // never write outside the folder
	// Attachment files are named by attachment ID ("<id>.pdf", "<id>-thumb.jpg").
	const renamed = rest.replace(
		/^files\/([^/.]+?)(-thumb)?(\.[a-z]+)$/,
		(_all, id: string, thumb: string | undefined, ext: string) =>
			`files/${idMap.get(id) ?? id}${thumb ?? ''}${ext}`
	);
	return path.join(assetUploadDir(dataDir, prefix.replace(/\/$/, '')), renamed);
}

/**
 * Applies a plan: writes files first, then all records in one transaction. If anything fails
 * the transaction rolls back and the new files are removed, so nothing is half-imported.
 */
export async function applyImport(
	db: Db,
	dataDir: string,
	zipPath: string,
	plan: ImportPlan,
	userId: string | null
): Promise<void> {
	const written: string[] = [];

	try {
		await streamZip(zipPath, (name) => {
			const target = targetFor(plan, plan.idMap, name, dataDir);
			if (!target || fs.existsSync(target)) return null;
			return (bytes) => {
				fs.mkdirSync(path.dirname(target), { recursive: true });
				fs.writeFileSync(target, bytes);
				written.push(target);
			};
		});

		db.transaction((tx) => {
			for (const { key, row, action } of plan.writes) {
				const table = TABLES.find((t) => t.key === key)!.table;
				const values = row as never;
				if (action === 'insert') tx.insert(table).values(values).onConflictDoNothing().run();
				else
					tx.update(table)
						.set(values)
						.where(eq((table as unknown as { id: never }).id, row.id as never))
						.run();
			}
		});
	} catch (e) {
		for (const file of written) fs.rmSync(file, { force: true });
		if (e instanceof ImportError) throw e;
		throw new ImportError(
			`The import failed and nothing was changed: ${e instanceof Error ? e.message : String(e)}`
		);
	}

	// New assets go at the end of the importer's garage.
	if (userId && plan.newAssetIds.length > 0) {
		const order = listGarage(db, userId, { show: 'active' }).map((c) => c.asset.id);
		setGarageOrder(db, userId, order);
	}
	rebuildSearchIndex(db);
}
