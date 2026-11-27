// GET /reports/csv?table=month|year|category|type|asset — one report table as a spreadsheet,
// for the same asset and period as the reports page (same query string).

import { error } from '@sveltejs/kit';
import { centsToPlain, csvResponse, toCsv } from '#lib/server/csv.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { reportParams } from '#lib/server/report-params.ts';
import { spendReport } from '#lib/server/reports.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	const p = reportParams(db, user.id, url, today());
	const r = spendReport(db, p.assetIds, p.from, p.to);
	const table = url.searchParams.get('table');
	const period = `${p.from}_to_${p.to}`;

	const simple = (label: string, rows: { key: string; currency: string; cents: number }[]) =>
		toCsv(
			[label, 'Amount', 'Currency'],
			rows.map((x) => [x.key, centsToPlain(x.cents), x.currency])
		);

	switch (table) {
		case 'month':
			return csvResponse(`spend-by-month_${period}.csv`, simple('Month', r.byMonth));
		case 'year':
			return csvResponse(`spend-by-year_${period}.csv`, simple('Year', r.byYear));
		case 'category':
			return csvResponse(`spend-by-category_${period}.csv`, simple('Category', r.byCategory));
		case 'type':
			return csvResponse(`spend-by-kind_${period}.csv`, simple('Kind of work', r.byType));
		case 'asset':
			return csvResponse(
				`cost-per-distance_${period}.csv`,
				toCsv(
					['Vehicle', 'Spent', 'Currency', 'Distance', 'Unit', 'Cost per unit'],
					r.perAsset.map((a) => [
						a.name,
						centsToPlain(a.cents),
						a.currency,
						a.distance ?? '',
						a.unit ?? '',
						a.perUnitCents == null ? '' : (a.perUnitCents / 100).toFixed(3)
					])
				)
			);
		default:
			error(404, 'Unknown report table');
	}
};
