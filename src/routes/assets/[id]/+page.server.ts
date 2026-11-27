// Asset Overview: the landing page for one vehicle. In Phase 1 it shows the header,
// meters and recent readings; maintenance, service and costs join it in later phases.

import { requireAsset } from '#lib/server/access.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listReadings } from '#lib/server/meters.ts';
import { saveReadingFromForm } from '#lib/server/reading-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	// Page and layout loads run at the same time, so each checks access itself.
	requireAsset(db, user.id, params.id, 'viewer');
	return {
		today: today(),
		recentReadings: listReadings(db, params.id, 5)
	};
};

export const actions: Actions = {
	addReading: async ({ request, params, locals }) => {
		const user = requireUser(locals);
		const db = getDb();
		requireAsset(db, user.id, params.id, 'editor');
		return saveReadingFromForm(db, params.id, await request.formData(), today());
	}
};
