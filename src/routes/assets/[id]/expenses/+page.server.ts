// Expenses tab: every cost for the asset, newest first, with filters (date range, category,
// kind of work, tag) and totals, plus recurring rules. The same filters drive the CSV download.

import { requireAsset } from '#lib/server/access.ts';
import { getDb } from '#lib/server/db/index.ts';
import {
	categoriesFor,
	filtersFromUrl,
	listExpenses,
	totalsByCurrency
} from '#lib/server/expenses.ts';
import { requireUser } from '#lib/server/guards.ts';
import { today } from '#lib/server/dates.ts';
import { listRules, nextDate } from '#lib/server/recurring.ts';
import { knownTags } from '#lib/server/search.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	const filters = filtersFromUrl(url);
	const rows = listExpenses(db, [params.id], filters);
	return {
		filters,
		expenses: rows,
		totals: totalsByCurrency(rows),
		categories: categoriesFor(db, user.id),
		tagOptions: knownTags(db, user.id),
		query: url.search,
		rules: listRules(db, params.id).map((r) => ({
			...r,
			next: r.active ? nextDate(r, today()) : null
		}))
	};
};
