// My templates: starter schedules saved from your own vehicles. Listed here so they can be
// deleted; they are created from a vehicle's Schedule tab and used on its starter schedule.

import { z } from 'zod';
import { getDb } from '#lib/server/db/index.ts';
import { parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { deleteTemplate, listTemplates } from '#lib/server/templates.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const user = requireUser(locals);
	return { templates: listTemplates(getDb(), user.id) };
};

export const actions: Actions = {
	delete: async ({ request, locals }) => {
		const user = requireUser(locals);
		const parsed = parseForm(z.object({ templateId: z.string() }), await request.formData());
		if (!parsed.ok) return parsed.failure;
		deleteTemplate(getDb(), user.id, parsed.data.templateId);
	}
};
