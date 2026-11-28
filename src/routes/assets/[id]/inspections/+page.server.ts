// Inspections tab: past inspections (with how many items failed) and the checklists that can
// be started: built-in ones for this kind of vehicle and the user's own.

import { requireAsset } from '#lib/server/access.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listInspections, templatesFor } from '#lib/server/inspections.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	const { asset } = requireAsset(db, user.id, params.id, 'viewer');
	return {
		inspections: listInspections(db, asset.id),
		templates: templatesFor(db, user.id, asset.type).map((t) => ({
			id: t.id,
			name: t.name,
			count: t.items.length,
			builtIn: t.builtIn
		}))
	};
};
