// My templates: starter schedules saved from your vehicles (delete only; they are made on a
// Schedule tab), and your own inspection checklists (made and deleted here).

import { z } from 'zod';
import { ASSET_TYPES } from '#lib/asset-types.ts';
import {
	deleteInspectionTemplate,
	listInspectionTemplates,
	saveInspectionTemplate,
	templateSchema
} from '#lib/server/inspections.ts';
import { failFromError } from '#lib/server/forms.ts';
import { getDb } from '#lib/server/db/index.ts';
import { parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { deleteTemplate, listTemplates } from '#lib/server/templates.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const user = requireUser(locals);
	return {
		templates: listTemplates(getDb(), user.id),
		checklists: listInspectionTemplates(getDb(), user.id)
	};
};

export const actions: Actions = {
	delete: async ({ request, locals }) => {
		const user = requireUser(locals);
		const parsed = parseForm(z.object({ templateId: z.string() }), await request.formData());
		if (!parsed.ok) return parsed.failure;
		deleteTemplate(getDb(), user.id, parsed.data.templateId);
	},

	addChecklist: async ({ request, locals }) => {
		const user = requireUser(locals);
		const formData = await request.formData();
		const parsed = parseForm(templateSchema, formData);
		if (!parsed.ok) return parsed.failure;
		const type = (ASSET_TYPES as readonly string[]).includes(parsed.data.assetType ?? '')
			? (parsed.data.assetType as (typeof ASSET_TYPES)[number])
			: null;
		try {
			saveInspectionTemplate(getDb(), user.id, { ...parsed.data, assetType: type });
		} catch (e) {
			return failFromError(e, formData);
		}
		return { done: `Saved "${parsed.data.name}".` };
	},

	deleteChecklist: async ({ request, locals }) => {
		const user = requireUser(locals);
		const parsed = parseForm(z.object({ checklistId: z.string() }), await request.formData());
		if (!parsed.ok) return parsed.failure;
		deleteInspectionTemplate(getDb(), user.id, parsed.data.checklistId);
	}
};
