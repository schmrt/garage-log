// One expense: details, edit form, files (including those on its linked service record),
// and delete. A service's cost can be edited here too; it stays linked to the record.

import { error, redirect } from '@sveltejs/kit';
import { requireAsset } from '#lib/server/access.ts';
import { listForExpense } from '#lib/server/attachments.ts';
import { getConfig } from '#lib/server/config.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import {
	categoriesFor,
	deleteExpense,
	expenseSchema,
	getExpense,
	updateExpense
} from '#lib/server/expenses.ts';
import { parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import { knownTags } from '#lib/server/search.ts';
import { getServiceRecord } from '#lib/server/service.ts';
import { deleteFromForm, uploadFromForm } from '#lib/server/upload-actions.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	const expense = getExpense(db, params.id, params.expenseId);
	if (!expense) error(404, 'Not found');
	const service = expense.serviceRecordId
		? getServiceRecord(db, params.id, expense.serviceRecordId)
		: undefined;
	return {
		expense,
		serviceDate: service?.record.date ?? null,
		files: listForExpense(db, expense.id),
		categories: categoriesFor(db, user.id),
		tagOptions: knownTags(db, user.id),
		today: today(),
		warning: url.searchParams.get('warning')
	};
};

export const actions: Actions = {
	save: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const user = requireUser(locals);
		const parsed = parseForm(expenseSchema, await request.formData());
		if (!parsed.ok) return parsed.failure;
		updateExpense(getDb(), asset.id, params.expenseId, user.id, parsed.data);
		return { done: 'Saved.' };
	},

	delete: ({ params, locals }) => {
		const asset = editableAsset(locals, params.id);
		deleteExpense(getDb(), getConfig().dataDir, asset.id, params.expenseId);
		redirect(303, `/assets/${asset.id}/expenses`);
	},

	upload: async ({ request, params, locals }) => {
		const expense = getExpense(getDb(), params.id, params.expenseId);
		if (!expense) error(404, 'Not found');
		return uploadFromForm(locals, await request.formData(), {
			assetId: params.id,
			expenseId: expense.id
		});
	},

	deleteFile: async ({ request, params, locals }) => {
		deleteFromForm(locals, await request.formData(), params.id);
	}
};
