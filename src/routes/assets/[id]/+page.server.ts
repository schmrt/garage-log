// Asset Overview: the landing page for one vehicle. What is it, what does it need next,
// and what was done recently, plus a cost snapshot.

import { requireAsset } from '#lib/server/access.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listScheduleWithDue } from '#lib/server/schedule.ts';
import { listServiceRecords } from '#lib/server/service.ts';
import { costSnapshot } from '#lib/server/reports.ts';
import { saveReadingFromForm } from '#lib/server/reading-form.ts';
import { pinnedSpecs } from '#lib/server/specs.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	// Page and layout loads run at the same time, so each checks access itself.
	requireAsset(db, user.id, params.id, 'viewer');
	const schedule = listScheduleWithDue(db, params.id, today());
	return {
		today: today(),
		upcoming: schedule.filter((x) => x.due.state !== 'done'),
		hasSchedule: schedule.length > 0,
		recentService: listServiceRecords(db, params.id, 5),
		costs: costSnapshot(db, params.id, today()),
		pinnedSpecs: pinnedSpecs(db, params.id)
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
