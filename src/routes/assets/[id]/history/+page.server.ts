// History tab: every service record for the asset, newest first.
// Records can be back-dated, so the order is by service date, not entry date.

import { requireAsset } from '#lib/server/access.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listServiceRecords } from '#lib/server/service.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	return { records: listServiceRecords(db, params.id) };
};
