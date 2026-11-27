// One service record: view it, edit it, or delete it. Editing or deleting recalculates
// the schedule, because due dates are always worked out from the history.

import { error, fail, redirect } from '@sveltejs/kit';
import { requireAsset } from '#lib/server/access.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listMeters } from '#lib/server/meters.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import {
	deleteServiceRecord,
	getServiceRecord,
	parseServiceForm,
	serviceFormItems,
	updateServiceRecord
} from '#lib/server/service.ts';
import { initialFromForm, initialFromRecord } from '#lib/server/service-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	const details = getServiceRecord(db, params.id, params.recordId);
	if (!details) error(404, 'Not found');
	const linkedIds = details.lines
		.map((l) => l.scheduleItemId)
		.filter((id): id is string => Boolean(id));
	return {
		...details,
		today: today(),
		items: serviceFormItems(db, params.id, linkedIds),
		initial: initialFromRecord(details),
		warning: url.searchParams.get('warning'),
		editing: url.searchParams.has('edit')
	};
};

export const actions: Actions = {
	save: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const db = getDb();
		const existing = getServiceRecord(db, asset.id, params.recordId);
		if (!existing) error(404, 'Not found');
		const linkedIds = existing.lines
			.map((l) => l.scheduleItemId)
			.filter((id): id is string => Boolean(id));
		const formData = await request.formData();
		const parsed = parseServiceForm(
			formData,
			listMeters(db, asset.id),
			serviceFormItems(db, asset.id, linkedIds),
			today()
		);
		if (!parsed.ok) return fail(400, { errors: parsed.errors, initial: initialFromForm(formData) });
		const { warnings } = updateServiceRecord(db, asset.id, params.recordId, parsed.data);
		const query = warnings.length > 0 ? `?warning=${encodeURIComponent(warnings[0])}` : '';
		redirect(303, `/assets/${asset.id}/service/${params.recordId}${query}`);
	},

	delete: ({ params, locals }) => {
		const asset = editableAsset(locals, params.id);
		deleteServiceRecord(getDb(), asset.id, params.recordId);
		redirect(303, `/assets/${asset.id}/history`);
	}
};
