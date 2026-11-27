// One recurring cost: change, pause or delete it. Entries it already created are ordinary
// expenses and stay as they are; changes apply to future dates only.

import { error, redirect } from '@sveltejs/kit';
import { requireAsset } from '#lib/server/access.ts';
import { centsToInput } from '#lib/format.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { categoriesFor } from '#lib/server/expenses.ts';
import { field, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { deleteRule, getRule, nextDate, ruleSchema, updateRule } from '#lib/server/recurring.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	const rule = getRule(db, params.id, params.ruleId);
	if (!rule) error(404, 'Not found');
	return {
		rule,
		next: rule.active ? nextDate(rule, today()) : null,
		categories: categoriesFor(db, user.id),
		values: {
			amountCents: centsToInput(rule.amountCents),
			category: rule.category,
			frequency: rule.frequency,
			startDate: rule.startDate,
			endDate: rule.endDate ?? '',
			vendor: rule.vendor,
			note: rule.note,
			active: rule.active ? 'on' : ''
		}
	};
};

export const actions: Actions = {
	save: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const formData = await request.formData();
		const parsed = parseForm(ruleSchema, formData);
		if (!parsed.ok) return parsed.failure;
		const active = field.checkbox().parse(formData.get('active'));
		updateRule(getDb(), asset.id, params.ruleId, { ...parsed.data, active }, today());
		return { done: 'Saved.' };
	},

	delete: ({ params, locals }) => {
		const asset = editableAsset(locals, params.id);
		deleteRule(getDb(), asset.id, params.ruleId);
		redirect(303, `/assets/${asset.id}/expenses`);
	}
};
