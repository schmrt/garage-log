// Add vehicle: asks only for type, name and current mileage (or hours).
// Everything else can be filled in later on the asset's Settings tab.

import { redirect } from '@sveltejs/kit';
import { createAsset, newAssetSchema } from '#lib/server/assets.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listMeters } from '#lib/server/meters.ts';
import { starterOffer } from '#lib/server/schedule.ts';
import { listTemplates } from '#lib/server/templates.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const user = requireUser(locals);
	return { distanceUnit: user.prefDistanceUnit };
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const user = requireUser(locals);
		const parsed = parseForm(newAssetSchema, await request.formData());
		if (!parsed.ok) return parsed.failure;
		const db = getDb();
		const asset = createAsset(db, user.id, parsed.data, today());
		// Offer the starter schedule straight away when there is one for this type, or a saved one.
		if (
			starterOffer(asset.type, listMeters(db, asset.id)).length > 0 ||
			listTemplates(db, user.id).length > 0
		) {
			redirect(303, `/assets/${asset.id}/schedule/starter?new`);
		}
		redirect(303, `/assets/${asset.id}`);
	}
};
