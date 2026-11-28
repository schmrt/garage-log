// GET /data/spreadsheet/template?kind=service|expense|reading — a CSV with the expected columns
// and one example row, to fill in and import.

import { csvResponse } from '#lib/server/csv.ts';
import { requireUser } from '#lib/server/guards.ts';
import { templateCsv, type Kind } from '#lib/server/spreadsheet/importer.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, url }) => {
	requireUser(locals);
	const raw = url.searchParams.get('kind');
	const kind: Kind = raw === 'expense' || raw === 'reading' || raw === 'fuel' ? raw : 'service';
	return csvResponse(`garage-log-${kind}-template.csv`, templateCsv(kind));
};
