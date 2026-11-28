// Components tab: parts with their own life on this vehicle (installed), or last on it (on the
// shelf, retired), each with its lifetime use. Editors add new ones here.

import { redirect } from '@sveltejs/kit';
import { requireAsset } from '#lib/server/access.ts';
import { componentSchema, createComponent, listComponents } from '#lib/server/components.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	return { components: listComponents(db, params.id, today()) };
};

export const actions: Actions = {
	add: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const parsed = parseForm(componentSchema, await request.formData());
		if (!parsed.ok) return parsed.failure;
		const c = createComponent(getDb(), asset.id, requireUser(locals).prefCurrency, parsed.data);
		// Straight to its page, where it can be installed.
		redirect(303, `/assets/${asset.id}/components/${c.id}`);
	}
};
