// Add an expense (editors and owners). The amount is stored in the user's currency.
// A receipt can be attached in the same step.

import { redirect } from '@sveltejs/kit';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { categoriesFor, createExpense, expenseSchema } from '#lib/server/expenses.ts';
import { parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import { knownTags } from '#lib/server/search.ts';
import { uploadFromForm } from '#lib/server/upload-actions.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	editableAsset(locals, params.id);
	const user = requireUser(locals);
	const db = getDb();
	return {
		today: today(),
		categories: categoriesFor(db, user.id),
		tagOptions: knownTags(db, user.id)
	};
};

export const actions: Actions = {
	default: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const user = requireUser(locals);
		const formData = await request.formData();
		const parsed = parseForm(expenseSchema, formData);
		if (!parsed.ok) return parsed.failure;
		const expense = createExpense(getDb(), asset.id, user.id, user.prefCurrency, parsed.data);
		let query = '';
		if (formData.getAll('files').some((f) => f instanceof File && f.size > 0)) {
			const result = await uploadFromForm(locals, formData, {
				assetId: asset.id,
				expenseId: expense.id
			});
			if ('uploadError' in result) query = `?warning=${encodeURIComponent(result.uploadError)}`;
		}
		redirect(303, `/assets/${asset.id}/expenses/${expense.id}${query}`);
	}
};
