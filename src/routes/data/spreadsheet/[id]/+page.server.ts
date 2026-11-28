// Spreadsheet import, steps 2–3: choose the sheet and header row, map columns to fields
// (guessed for you), then preview every row as ready, already here, or invalid; then import.

import { fail, redirect } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { UserError } from '#lib/server/errors.ts';
import { requireUser } from '#lib/server/guards.ts';
import {
	checkRows,
	FIELDS,
	importRows,
	rememberMapping
} from '#lib/server/spreadsheet/importer.ts';
import { openUpload } from '#lib/server/spreadsheet/session.ts';
import {
	discardSheetUpload,
	getSheetUpload,
	updateSheetSettings
} from '#lib/server/spreadsheet/uploads.ts';
import { cellText } from '#lib/server/spreadsheet/values.ts';
import { listGarage } from '#lib/server/assets.ts';
import type { Actions, PageServerLoad } from './$types';

/** How many rows the preview table shows; counts always cover every row. */
const SHOWN = 200;

export const load: PageServerLoad = async ({ params, locals }) => {
	const user = requireUser(locals);
	const meta = getSheetUpload(params.id, user.id);
	const db = getDb();
	const { sheets, settings } = await openUpload(db, meta);
	const sheet = sheets[settings.sheet] ?? sheets[0];
	const preview = checkRows(db, user.id, sheet, settings);
	const assetName = settings.assetId
		? listGarage(db, user.id, { show: 'active' }).find((c) => c.asset.id === settings.assetId)
				?.asset.name
		: null;
	return {
		uploadId: params.id,
		fileName: meta.fileName,
		sheetNames: sheets.map((s) => s.name),
		settings,
		fields: FIELDS[settings.kind],
		headers: preview.headers.map((h, i) => h || `Column ${i + 1}`),
		needsDateOrder: preview.needsDateOrder,
		counts: preview.counts,
		rows: preview.rows.slice(0, SHOWN).map((r) => ({
			line: r.line,
			status: r.status,
			reason: r.reason ?? '',
			cells: r.cells.map(cellText)
		})),
		total: preview.rows.length,
		assetName: assetName ?? null
	};
};

export const actions: Actions = {
	/** Saves the choices on the form and shows the preview again. */
	configure: async ({ params, locals, request }) => {
		const user = requireUser(locals);
		const meta = getSheetUpload(params.id, user.id);
		const { settings } = await openUpload(getDb(), meta);
		const form = await request.formData();
		const num = (name: string, fallback: number) => {
			const n = Number(form.get(name));
			return Number.isInteger(n) && n >= 0 ? n : fallback;
		};
		const mapping: Record<string, number | null> = {};
		for (const field of FIELDS[settings.kind]) {
			const v = form.get(`map_${field.key}`);
			mapping[field.key] = v === null || v === '' ? null : Number(v);
		}
		const sheetChanged = num('sheet', settings.sheet) !== settings.sheet;
		const dateOrder = form.get('dateOrder');
		updateSheetSettings(params.id, meta, {
			...settings,
			sheet: num('sheet', settings.sheet),
			headerRow: Math.max(1, num('headerRow', settings.headerRow)),
			// A different sheet has different columns, so guess again.
			mapping: sheetChanged ? settings.mapping : mapping,
			dateOrder: dateOrder === 'mdy' || dateOrder === 'dmy' ? dateOrder : null,
			matchSchedule: form.get('matchSchedule') === 'on'
		});
	},

	import: async ({ params, locals }) => {
		const user = requireUser(locals);
		const meta = getSheetUpload(params.id, user.id);
		const db = getDb();
		const { sheets, settings } = await openUpload(db, meta);
		const sheet = sheets[settings.sheet] ?? sheets[0];
		const preview = checkRows(db, user.id, sheet, settings);
		try {
			const { count } = importRows(
				db,
				user.id,
				user.prefCurrency,
				meta.fileName,
				settings.kind,
				preview,
				user.prefVolumeUnit
			);
			rememberMapping(db, user.id, settings.kind, preview.headers, settings.mapping);
			discardSheetUpload(params.id, meta);
			redirect(303, `/data/spreadsheet?done=${count}`);
		} catch (e) {
			if (e instanceof UserError) return fail(400, { message: e.message });
			throw e;
		}
	},

	cancel: ({ params, locals }) => {
		const user = requireUser(locals);
		discardSheetUpload(params.id, getSheetUpload(params.id, user.id));
		redirect(303, '/data/spreadsheet');
	}
};
