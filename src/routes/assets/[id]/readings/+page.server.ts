// Readings tab: every meter reading for the asset, newest first. Editors can add a
// back-dated reading or delete a mistaken one.

import { z } from 'zod';
import { requireAsset } from '#lib/server/access.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { deleteReading, listReadings } from '#lib/server/meters.ts';
import { saveReadingFromForm } from '#lib/server/reading-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	return { today: today(), readings: listReadings(db, params.id, 500) };
};

export const actions: Actions = {
	addReading: async ({ request, params, locals }) => {
		const user = requireUser(locals);
		const db = getDb();
		requireAsset(db, user.id, params.id, 'editor');
		return saveReadingFromForm(db, params.id, await request.formData(), today());
	},

	deleteReading: async ({ request, params, locals }) => {
		const user = requireUser(locals);
		const db = getDb();
		requireAsset(db, user.id, params.id, 'editor');
		const parsed = parseForm(z.object({ readingId: z.string() }), await request.formData());
		if (!parsed.ok) return parsed.failure;
		deleteReading(db, params.id, parsed.data.readingId);
	}
};
