// GET /data/spreadsheet/<id>/invalid.csv — the rows that could not be imported, with the reason
// in a first column, so they can be fixed in a spreadsheet and uploaded again.

import { csvResponse, toCsv } from '#lib/server/csv.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { checkRows } from '#lib/server/spreadsheet/importer.ts';
import { openUpload } from '#lib/server/spreadsheet/session.ts';
import { getSheetUpload } from '#lib/server/spreadsheet/uploads.ts';
import { cellText } from '#lib/server/spreadsheet/values.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, locals }) => {
	const user = requireUser(locals);
	const meta = getSheetUpload(params.id, user.id);
	const db = getDb();
	const { sheets, settings } = await openUpload(db, meta);
	const preview = checkRows(db, user.id, sheets[settings.sheet] ?? sheets[0], settings);
	const invalid = preview.rows.filter((r) => r.status === 'invalid');
	const csv = toCsv(
		['Problem', 'Row', ...preview.headers],
		invalid.map((r) => [r.reason ?? '', r.line, ...r.cells.map(cellText)])
	);
	return csvResponse(`${meta.fileName.replace(/\.[^.]+$/, '')}-invalid-rows.csv`, csv);
};
