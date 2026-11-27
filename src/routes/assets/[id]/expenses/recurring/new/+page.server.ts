// Add a recurring cost (editors and owners). Entries already due, from the first date up to
// today, are created straight away.

import { redirect } from '@sveltejs/kit';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { categoriesFor } from '#lib/server/expenses.ts';
import { failFromError, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { createRule, ruleSchema } from '#lib/server/recurring.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	editableAsset(locals, params.id);
	const user = requireUser(locals);
	return { today: today(), categories: categoriesFor(getDb(), user.id) };
};

export const actions: Actions = {
	default: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const user = requireUser(locals);
		const formData = await request.formData();
		const parsed = parseForm(ruleSchema, formData);
		if (!parsed.ok) return parsed.failure;
		try {
			createRule(getDb(), asset.id, user.id, user.prefCurrency, parsed.data, today());
		} catch (e) {
			return failFromError(e, formData);
		}
		redirect(303, `/assets/${asset.id}/expenses`);
	}
};
