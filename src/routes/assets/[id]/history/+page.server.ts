// History tab: every service record for the asset, newest first, filterable by date range,
// kind of work and tag. Records can be back-dated, so the order is by service date.

import { requireAsset } from '#lib/server/access.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { knownTags } from '#lib/server/search.ts';
import { filterHistory, historyFiltersFromUrl, listServiceRecords } from '#lib/server/service.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	const filters = historyFiltersFromUrl(url);
	return {
		filters,
		records: filterHistory(listServiceRecords(db, params.id), filters),
		tagOptions: knownTags(db, user.id),
		query: url.search
	};
};
