// Loads an uploaded spreadsheet with its current settings (guessing them the first time),
// shared by the preview page and the "download invalid rows" CSV.

import type { Db } from '../db/index.ts';
import {
	guessMapping,
	loadUpload,
	rememberedMapping,
	type Settings,
	type Sheet
} from './importer.ts';
import { cellText } from './values.ts';
import type { SheetUpload } from './uploads.ts';

/** The first row that has two or more filled cells is most likely the header row. */
function guessHeaderRow(sheet: Sheet): number {
	const index = sheet.rows.findIndex((r) => r.filter((c) => cellText(c) !== '').length >= 2);
	return index >= 0 ? index + 1 : 1;
}

export async function openUpload(
	db: Db,
	meta: SheetUpload
): Promise<{ sheets: Sheet[]; settings: Settings }> {
	const sheets = await loadUpload(meta.file, meta.fileName);
	if (meta.settings) return { sheets, settings: meta.settings };
	const sheet = sheets[0];
	const headerRow = guessHeaderRow(sheet);
	const headers = (sheet.rows[headerRow - 1] ?? []).map(cellText);
	const mapping = guessMapping(meta.kind, headers, rememberedMapping(db, meta.userId, meta.kind));
	// With a chosen vehicle, a vehicle column is not needed.
	if (meta.assetId) mapping.vehicle = null;
	return {
		sheets,
		settings: {
			kind: meta.kind,
			sheet: 0,
			headerRow,
			mapping,
			assetId: meta.assetId,
			dateOrder: null,
			matchSchedule: meta.kind === 'service'
		}
	};
}
