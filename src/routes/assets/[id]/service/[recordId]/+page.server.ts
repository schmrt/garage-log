// One service record: view it, edit it, delete it, and add or remove its files.
// Editing or deleting recalculates the schedule, because due dates come from the history.

import { error, fail, redirect } from '@sveltejs/kit';
import { requireAsset } from '#lib/server/access.ts';
import { listForServiceRecord } from '#lib/server/attachments.ts';
import { getConfig } from '#lib/server/config.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { expenseForServiceRecord } from '#lib/server/expenses.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listMeters } from '#lib/server/meters.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import { knownTags } from '#lib/server/search.ts';
import {
	deleteServiceRecord,
	getServiceRecord,
	parseServiceForm,
	serviceFormItems,
	updateServiceRecord
} from '#lib/server/service.ts';
import { initialFromForm, initialFromRecord } from '#lib/server/service-form.ts';
import { queueAssetCheck } from '#lib/server/notify/scheduler.ts';
import { deleteFromForm, uploadFromForm } from '#lib/server/upload-actions.ts';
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
	const expense = expenseForServiceRecord(db, details.record.id) ?? null;
	return {
		...details,
		expense,
		files: listForServiceRecord(db, details.record.id),
		today: today(),
		items: serviceFormItems(db, params.id, linkedIds),
		initial: initialFromRecord(details, expense?.amountCents ?? null),
		tagOptions: knownTags(db, user.id),
		warning: url.searchParams.get('warning'),
		editing: url.searchParams.has('edit')
	};
};

export const actions: Actions = {
	save: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const user = requireUser(locals);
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
		// An existing cost keeps its currency; a new one uses the editor's.
		const currency = expenseForServiceRecord(db, params.recordId)?.currency ?? user.prefCurrency;
		const { warnings } = updateServiceRecord(db, asset.id, params.recordId, parsed.data, currency);
		queueAssetCheck(asset.id);
		const query = warnings.length > 0 ? `?warning=${encodeURIComponent(warnings[0])}` : '';
		redirect(303, `/assets/${asset.id}/service/${params.recordId}${query}`);
	},

	delete: ({ params, locals }) => {
		const asset = editableAsset(locals, params.id);
		deleteServiceRecord(getDb(), getConfig().dataDir, asset.id, params.recordId);
		redirect(303, `/assets/${asset.id}/history`);
	},

	upload: async ({ request, params, locals }) => {
		const details = getServiceRecord(getDb(), params.id, params.recordId);
		if (!details) error(404, 'Not found');
		return uploadFromForm(locals, await request.formData(), {
			assetId: params.id,
			serviceRecordId: details.record.id
		});
	},

	deleteFile: async ({ request, params, locals }) => {
		deleteFromForm(locals, await request.formData(), params.id);
	}
};
