// Reports: spending by month, year, category and kind of work, and cost per mile, for one
// asset or the whole garage over a chosen period. Every table can be downloaded as CSV.

import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { reportParams } from '#lib/server/report-params.ts';
import { spendReport } from '#lib/server/reports.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	const params = reportParams(db, user.id, url, today());
	return {
		assets: params.visible,
		asset: params.asset,
		from: params.from,
		to: params.to,
		report: spendReport(db, params.assetIds, params.from, params.to),
		query: url.search
	};
};
