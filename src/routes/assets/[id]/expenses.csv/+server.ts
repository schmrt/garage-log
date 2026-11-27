// GET /assets/<id>/expenses.csv — the asset's expenses as a spreadsheet, using the same
// filters as the Expenses tab (from, to, category, type, tag in the query string).

import { requireAsset } from '#lib/server/access.ts';
import { centsToPlain, csvResponse, toCsv } from '#lib/server/csv.ts';
import { getDb } from '#lib/server/db/index.ts';
import { filtersFromUrl, listExpenses } from '#lib/server/expenses.ts';
import { requireUser } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params, locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	const { asset } = requireAsset(db, user.id, params.id, 'viewer');
	const rows = listExpenses(db, [asset.id], filtersFromUrl(url));
	const csv = toCsv(
		['Date', 'Category', 'Amount', 'Currency', 'Vendor', 'Kind', 'From service', 'Tags', 'Note'],
		rows.map((e) => [
			e.date,
			e.category,
			centsToPlain(e.amountCents),
			e.currency,
			e.vendor,
			e.type ?? '',
			e.serviceRecordId ? 'yes' : '',
			e.tags,
			e.note
		])
	);
	return csvResponse(`${asset.name}-expenses.csv`, csv);
};
