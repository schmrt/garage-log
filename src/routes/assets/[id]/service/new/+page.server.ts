// Log a service. "Mark done" links here with ?items=<id>,<id> to pre-tick those items.
// Saving adds the readings and resets the ticked items (their history now includes this date).

import { redirect } from '@sveltejs/kit';
import { fail } from '@sveltejs/kit';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { listMeters } from '#lib/server/meters.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import { createServiceRecord, parseServiceForm, serviceFormItems } from '#lib/server/service.ts';
import { initialForNew, initialFromForm } from '#lib/server/service-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals, url }) => {
	const asset = editableAsset(locals, params.id);
	const db = getDb();
	const items = serviceFormItems(db, asset.id);
	const ticked = (url.searchParams.get('items') ?? '').split(',').filter(Boolean);
	return {
		today: today(),
		items,
		initial: initialForNew(today(), ticked, items, listMeters(db, asset.id))
	};
};

export const actions: Actions = {
	default: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const db = getDb();
		const formData = await request.formData();
		const parsed = parseServiceForm(
			formData,
			listMeters(db, asset.id),
			serviceFormItems(db, asset.id),
			today()
		);
		if (!parsed.ok) return fail(400, { errors: parsed.errors, initial: initialFromForm(formData) });
		const { record, warnings } = createServiceRecord(db, asset.id, parsed.data);
		const query = warnings.length > 0 ? `?warning=${encodeURIComponent(warnings[0])}` : '';
		redirect(303, `/assets/${asset.id}/service/${record.id}${query}`);
	}
};
