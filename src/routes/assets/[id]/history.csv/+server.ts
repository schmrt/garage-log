// GET /assets/<id>/history.csv — service history as a spreadsheet: one row per line item,
// with the record's date, reading, shop and cost repeated so each row stands alone.

import { requireAsset } from '#lib/server/access.ts';
import { centsToPlain, csvResponse, toCsv } from '#lib/server/csv.ts';
import { getDb } from '#lib/server/db/index.ts';
import { expenseForServiceRecord } from '#lib/server/expenses.ts';
import { requireUser } from '#lib/server/guards.ts';
import { filterHistory, historyFiltersFromUrl, listServiceRecords } from '#lib/server/service.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params, locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	const { asset } = requireAsset(db, user.id, params.id, 'viewer');
	const records = filterHistory(listServiceRecords(db, asset.id), historyFiltersFromUrl(url));
	const rows = records.flatMap(({ record, lines, reading }) => {
		const cost = expenseForServiceRecord(db, record.id);
		return lines.map((line, i) => [
			record.date,
			reading ? reading.value : '',
			reading ? reading.unit : '',
			record.performedBy === 'shop' ? record.shopName || 'Shop' : 'Self',
			line.description,
			line.type,
			line.parts,
			// The cost belongs to the whole visit, so it is shown once, on the first line.
			i === 0 && cost ? centsToPlain(cost.amountCents) : '',
			i === 0 && cost ? cost.currency : '',
			record.tags,
			i === 0 ? record.notes : ''
		]);
	});
	const csv = toCsv(
		[
			'Date',
			'Reading',
			'Unit',
			'Done by',
			'Work',
			'Kind',
			'Parts',
			'Cost',
			'Currency',
			'Tags',
			'Notes'
		],
		rows
	);
	return csvResponse(`${asset.name}-service-history.csv`, csv);
};
