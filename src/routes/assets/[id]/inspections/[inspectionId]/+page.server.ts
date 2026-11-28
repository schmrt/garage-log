// One inspection: every answer with notes and photos. Each failed item offers a project card
// to plan the fix, or a service record if it was fixed on the spot.

import { error, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { requireAsset } from '#lib/server/access.ts';
import { getConfig } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { cardForFailedItem, deleteInspection, inspectionDetails } from '#lib/server/inspections.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	const details = inspectionDetails(db, params.id, params.inspectionId);
	if (!details) error(404, 'Not found');
	return { ...details, warning: url.searchParams.get('warning') };
};

export const actions: Actions = {
	card: async ({ request, params, locals }) => {
		editableAsset(locals, params.id);
		const user = requireUser(locals);
		const formData = await request.formData();
		const parsed = parseForm(z.object({ resultId: z.string() }), formData);
		if (!parsed.ok) return parsed.failure;
		let cardId: string;
		try {
			cardId = cardForFailedItem(
				getDb(),
				params.id,
				user.id,
				user.prefCurrency,
				params.inspectionId,
				parsed.data.resultId
			);
		} catch (e) {
			return failFromError(e, formData);
		}
		redirect(303, `/assets/${params.id}/projects/${cardId}`);
	},

	delete: ({ params, locals }) => {
		editableAsset(locals, params.id);
		deleteInspection(getDb(), getConfig().dataDir, params.id, params.inspectionId);
		redirect(303, `/assets/${params.id}/inspections`);
	}
};
