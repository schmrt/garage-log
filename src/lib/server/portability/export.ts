// Builds an export: manifest.json, data.json and a files/ folder, zipped into a temporary
// file so even a large garage never sits in memory. See docs/EXPORT_FORMAT.md.

import fs from 'node:fs';
import path from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import { strToU8, Zip, ZipDeflate, ZipPassThrough } from 'fflate';
import { APP_VERSION } from '../../app-info.ts';
import type { Db } from '../db/index.ts';
import {
	assets,
	attachments,
	boardColumns,
	cardChecklistItems,
	cardLinks,
	cardParts,
	componentInstallations,
	components,
	inspectionResults,
	inspections,
	inspectionTemplates,
	projectCards,
	scheduleItemSpecs,
	specEntries,
	specGroups,
	expenseCategories,
	expenseRules,
	expenses,
	fuelEntries,
	meterReadings,
	meters,
	scheduleEvents,
	scheduleItems,
	scheduleTemplates,
	serviceLineItems,
	serviceRecords
} from '../db/schema.ts';
import { assetUploadDir } from '../files.ts';
import { newId } from '../ids.ts';
import {
	FORMAT_NAME,
	FORMAT_VERSION,
	TABLES,
	type ExportData,
	type Manifest,
	type Row
} from './format.ts';

export type ExportScope =
	| { type: 'asset'; assetId: string; userId: string }
	| { type: 'user'; userId: string }
	| { type: 'instance'; includeSecrets: boolean };

const byId = (a: Row, b: Row) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Collects every record in scope, each table sorted by ID so two exports of the same data match. */
export function collectData(db: Db, scope: ExportScope): ExportData {
	const assetRows =
		scope.type === 'asset'
			? db.select().from(assets).where(eq(assets.id, scope.assetId)).all()
			: scope.type === 'user'
				? db.select().from(assets).where(eq(assets.ownerId, scope.userId)).all()
				: db.select().from(assets).all();
	const assetIds = assetRows.map((a) => a.id);
	const ids = assetIds.length > 0 ? assetIds : ['-'];

	const meterRows = db.select().from(meters).where(inArray(meters.assetId, ids)).all();
	const meterIds = meterRows.map((m) => m.id);
	const recordRows = db
		.select()
		.from(serviceRecords)
		.where(inArray(serviceRecords.assetId, ids))
		.all();
	const recordIds = recordRows.map((r) => r.id);
	const itemRows = db.select().from(scheduleItems).where(inArray(scheduleItems.assetId, ids)).all();
	const itemIds = itemRows.map((i) => i.id);

	// Rows belonging to rows already collected, e.g. entries of the exported spec groups.
	const childrenOf = <T extends Row>(rows: T[], select: (ids: string[]) => Row[]) =>
		rows.length ? select(rows.map((r) => r.id)) : [];
	const groupRows = db.select().from(specGroups).where(inArray(specGroups.assetId, ids)).all();
	const entryRows = childrenOf(groupRows, (g) =>
		db.select().from(specEntries).where(inArray(specEntries.groupId, g)).all()
	);
	const cardRows = db.select().from(projectCards).where(inArray(projectCards.assetId, ids)).all();
	const componentRows = db.select().from(components).where(inArray(components.assetId, ids)).all();
	const inspectionRows = db
		.select()
		.from(inspections)
		.where(inArray(inspections.assetId, ids))
		.all();

	const data: ExportData = {
		assets: assetRows,
		meters: meterRows,
		serviceRecords: recordRows,
		meterReadings: meterIds.length
			? db.select().from(meterReadings).where(inArray(meterReadings.meterId, meterIds)).all()
			: [],
		scheduleItems: itemRows,
		scheduleEvents: itemIds.length
			? db
					.select()
					.from(scheduleEvents)
					.where(inArray(scheduleEvents.scheduleItemId, itemIds))
					.all()
			: [],
		serviceLineItems: recordIds.length
			? db
					.select()
					.from(serviceLineItems)
					.where(inArray(serviceLineItems.serviceRecordId, recordIds))
					.all()
			: [],
		fuelEntries: db.select().from(fuelEntries).where(inArray(fuelEntries.assetId, ids)).all(),
		components: componentRows,
		// Only stretches on exported assets: a part moved from another person's vehicle keeps its
		// history there. In a user or instance export every stretch is included.
		componentInstallations: db
			.select()
			.from(componentInstallations)
			.where(inArray(componentInstallations.assetId, ids))
			.all(),
		specGroups: groupRows,
		specEntries: entryRows,
		scheduleItemSpecs: childrenOf(entryRows, (e) =>
			db.select().from(scheduleItemSpecs).where(inArray(scheduleItemSpecs.specEntryId, e)).all()
		),
		boardColumns: db.select().from(boardColumns).where(inArray(boardColumns.assetId, ids)).all(),
		projectCards: cardRows,
		cardChecklistItems: childrenOf(cardRows, (c) =>
			db.select().from(cardChecklistItems).where(inArray(cardChecklistItems.cardId, c)).all()
		),
		cardParts: childrenOf(cardRows, (c) =>
			db.select().from(cardParts).where(inArray(cardParts.cardId, c)).all()
		),
		cardLinks: childrenOf(cardRows, (c) =>
			db.select().from(cardLinks).where(inArray(cardLinks.cardId, c)).all()
		),
		inspections: inspectionRows,
		inspectionResults: childrenOf(inspectionRows, (i) =>
			db.select().from(inspectionResults).where(inArray(inspectionResults.inspectionId, i)).all()
		),
		expenseRules: db.select().from(expenseRules).where(inArray(expenseRules.assetId, ids)).all(),
		expenses: db.select().from(expenses).where(inArray(expenses.assetId, ids)).all(),
		attachments: db.select().from(attachments).where(inArray(attachments.assetId, ids)).all(),
		expenseCategories:
			scope.type === 'instance'
				? db.select().from(expenseCategories).all()
				: db
						.select()
						.from(expenseCategories)
						.where(eq(expenseCategories.userId, scope.userId))
						.all(),
		inspectionTemplates:
			scope.type === 'instance'
				? db.select().from(inspectionTemplates).all()
				: scope.type === 'user'
					? db
							.select()
							.from(inspectionTemplates)
							.where(eq(inspectionTemplates.userId, scope.userId))
							.all()
					: [],
		// Saved templates belong to a person, so a one-vehicle export leaves them out.
		scheduleTemplates:
			scope.type === 'instance'
				? db.select().from(scheduleTemplates).all()
				: scope.type === 'user'
					? db
							.select()
							.from(scheduleTemplates)
							.where(eq(scheduleTemplates.userId, scope.userId))
							.all()
					: []
	};

	if (scope.type === 'instance') {
		for (const { key, table } of TABLES) {
			if (key === 'notificationChannels' && !scope.includeSecrets) continue; // webhook URLs are secrets
			data[key] ??= db.select().from(table).all() as Row[];
		}
	}
	for (const key of Object.keys(data) as (keyof ExportData)[])
		data[key] = [...(data[key] ?? [])].sort(byId);
	return data;
}

/** Every stored file of the given assets, as [path inside the zip, path on disk]. */
function filesFor(dataDir: string, assetIds: string[]): [string, string][] {
	const result: [string, string][] = [];
	for (const assetId of assetIds) {
		const dir = assetUploadDir(dataDir, assetId);
		if (!fs.existsSync(dir)) continue;
		for (const rel of (fs.readdirSync(dir, { recursive: true }) as string[]).sort()) {
			const abs = path.join(dir, rel);
			if (fs.statSync(abs).isFile())
				result.push([`files/assets/${assetId}/${rel.split(path.sep).join('/')}`, abs]);
		}
	}
	return result;
}

export function buildManifest(data: ExportData, scope: ExportScope, exportedAt: string): Manifest {
	return {
		format: FORMAT_NAME,
		formatVersion: FORMAT_VERSION,
		appVersion: APP_VERSION,
		exportedAt,
		scope: { type: scope.type, includesSecrets: scope.type === 'instance' && scope.includeSecrets },
		counts: Object.fromEntries(Object.entries(data).map(([k, rows]) => [k, rows.length]))
	};
}

/**
 * Writes the export zip to a temporary file and returns its path. The caller streams it to
 * the browser and deletes it afterwards.
 */
export async function writeExportZip(
	db: Db,
	dataDir: string,
	scope: ExportScope,
	now = new Date()
): Promise<string> {
	const data = collectData(db, scope);
	const manifest = buildManifest(data, scope, now.toISOString());
	const tmpDir = path.join(dataDir, 'tmp');
	fs.mkdirSync(tmpDir, { recursive: true });
	const target = path.join(tmpDir, `export-${newId()}.zip`);
	const out = fs.openSync(target, 'w');

	await new Promise<void>((resolve, reject) => {
		const zip = new Zip((err, chunk, final) => {
			if (err) return reject(err);
			fs.writeSync(out, chunk);
			if (final) resolve();
		});
		const addJson = (name: string, value: unknown) => {
			const entry = new ZipDeflate(name, { level: 6 });
			zip.add(entry);
			entry.push(strToU8(JSON.stringify(value, null, 1)), true);
		};
		addJson('manifest.json', manifest);
		addJson('data.json', data);
		// Files are stored as-is (photos and PDFs are already compressed), read in 1 MB pieces.
		for (const [name, abs] of filesFor(
			dataDir,
			(data.assets ?? []).map((a) => a.id)
		)) {
			const entry = new ZipPassThrough(name);
			zip.add(entry);
			const fd = fs.openSync(abs, 'r');
			const buffer = Buffer.alloc(1024 * 1024);
			let read: number;
			while ((read = fs.readSync(fd, buffer)) > 0) {
				entry.push(new Uint8Array(buffer.subarray(0, read)), false);
			}
			entry.push(new Uint8Array(0), true);
			fs.closeSync(fd);
		}
		zip.end();
	}).finally(() => fs.closeSync(out));
	return target;
}
