// All projects: cards from every vehicle the user can see, open ones first, filterable by
// vehicle. Read-only here; each card links to its own page for changes.

import { listGarage } from '#lib/server/assets.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { cardsForAssets } from '#lib/server/projects.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	// Only assets the user can see: listGarage applies the same owner-or-shared rule as everywhere.
	const visible = [
		...listGarage(db, user.id, { show: 'active' }),
		...listGarage(db, user.id, { show: 'inactive' })
	].map((c) => ({ id: c.asset.id, name: c.asset.name }));
	const wanted = url.searchParams.get('asset');
	const chosen = visible.filter((a) => !wanted || a.id === wanted);
	const showDone = url.searchParams.get('show') === 'done';
	const cards = cardsForAssets(
		db,
		chosen.map((a) => a.id),
		today()
	).filter((c) => showDone || !c.isDone);
	return { assets: visible, asset: wanted ?? '', showDone, cards };
};
