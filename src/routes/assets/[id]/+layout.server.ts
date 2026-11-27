// Loads the asset for every tab under /assets/<id>/, after checking the user may see it.
// Data returned from a layout load is available to all the pages inside it.

import { requireAsset } from '#lib/server/access.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listMeters } from '#lib/server/meters.ts';
import { getUser } from '#lib/server/users.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	const { asset, role } = requireAsset(db, user.id, params.id, 'viewer');
	return {
		asset,
		role,
		meters: listMeters(db, asset.id),
		ownerName: role === 'owner' ? null : (getUser(db, asset.ownerId)?.displayName ?? null)
	};
};
