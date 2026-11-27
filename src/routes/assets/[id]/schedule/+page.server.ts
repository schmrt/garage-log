// Schedule tab: every maintenance item on the asset, most urgent first, with paused
// items listed separately. Links to add items or apply the starter schedule.

import { requireAsset } from '#lib/server/access.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listScheduleWithDue, starterOffer } from '#lib/server/schedule.ts';
import { listMeters } from '#lib/server/meters.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	const { asset } = requireAsset(db, user.id, params.id, 'viewer');
	const items = listScheduleWithDue(db, asset.id, today(), { includeInactive: true });
	return {
		active: items.filter((x) => x.item.active && x.due.state !== 'done'),
		finished: items.filter((x) => x.item.active && x.due.state === 'done'),
		paused: items.filter((x) => !x.item.active),
		hasStarter: starterOffer(asset.type, listMeters(db, asset.id)).length > 0
	};
};
