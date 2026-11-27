// Schedule tab: every maintenance item on the asset, most urgent first, with paused
// items listed separately. Links to add items or apply a starter schedule, and saves a template.

import { z } from 'zod';
import { requireAsset } from '#lib/server/access.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, field, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listScheduleWithDue, starterOffer } from '#lib/server/schedule.ts';
import { listMeters } from '#lib/server/meters.ts';
import { listTemplates, saveTemplate, templateItemsFromAsset } from '#lib/server/templates.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	const { asset } = requireAsset(db, user.id, params.id, 'viewer');
	const items = listScheduleWithDue(db, asset.id, today(), { includeInactive: true });
	return {
		active: items.filter((x) => x.item.active && x.due.state !== 'done'),
		finished: items.filter((x) => x.item.active && x.due.state === 'done'),
		paused: items.filter((x) => !x.item.active),
		hasStarter:
			starterOffer(asset.type, listMeters(db, asset.id)).length > 0 ||
			listTemplates(db, user.id).length > 0
	};
};

export const actions: Actions = {
	/** Saves this asset's repeating items as one of the user's own starter templates. */
	saveTemplate: async ({ request, params, locals }) => {
		const user = requireUser(locals);
		const db = getDb();
		const { asset } = requireAsset(db, user.id, params.id, 'editor');
		const formData = await request.formData();
		const parsed = parseForm(
			z.object({ templateName: field.requiredText('Template name', 60) }),
			formData
		);
		if (!parsed.ok) return parsed.failure;
		try {
			saveTemplate(db, user.id, {
				name: parsed.data.templateName,
				assetType: asset.type,
				items: templateItemsFromAsset(db, asset.id)
			});
		} catch (e) {
			return failFromError(e, formData);
		}
		return { templateSaved: parsed.data.templateName };
	}
};
