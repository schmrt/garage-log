// Add a maintenance item to an asset (editors and owners).
// The form's rules live in scheduleItemSchema in src/lib/server/schedule.ts.

import { redirect } from '@sveltejs/kit';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, parseForm } from '#lib/server/forms.ts';
import { createScheduleItem, scheduleItemSchema } from '#lib/server/schedule.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import { installedComponents } from '#lib/server/components.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	editableAsset(locals, params.id);
	return { today: today(), components: installedComponents(getDb(), params.id) };
};

export const actions: Actions = {
	default: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const formData = await request.formData();
		const parsed = parseForm(scheduleItemSchema, formData);
		if (!parsed.ok) return parsed.failure;
		try {
			createScheduleItem(getDb(), asset.id, parsed.data, today());
		} catch (e) {
			return failFromError(e, formData);
		}
		redirect(303, `/assets/${asset.id}/schedule`);
	}
};
