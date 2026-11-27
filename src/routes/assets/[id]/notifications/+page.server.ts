// Reminder choices for one vehicle, for the person looking at it: which of their channels
// (or none), and which kinds of reminder. Anyone who can see the vehicle sets their own.

import { z } from 'zod';
import { requireAsset } from '#lib/server/access.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, field, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { getRoute, listChannels, saveRoute } from '#lib/server/notify/settings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	const { role } = requireAsset(db, user.id, params.id, 'viewer');
	return {
		route: getRoute(db, user.id, params.id, role === 'owner'),
		channels: listChannels(db, user.id)
	};
};

const routeSchema = z.object({
	// "off", "default", or one of the user's channel IDs.
	target: z.string().min(1),
	dueSoon: field.checkbox(),
	overdue: field.checkbox(),
	overdueRepeat: field.checkbox(),
	staleMeter: field.checkbox(),
	weeklyDigest: field.checkbox()
});

export const actions: Actions = {
	default: async ({ request, params, locals }) => {
		const user = requireUser(locals);
		const db = getDb();
		requireAsset(db, user.id, params.id, 'viewer');
		const formData = await request.formData();
		const parsed = parseForm(routeSchema, formData);
		if (!parsed.ok) return parsed.failure;
		const { target, ...triggers } = parsed.data;
		try {
			saveRoute(db, user.id, params.id, {
				enabled: target !== 'off',
				channelId: target === 'off' || target === 'default' ? null : target,
				...triggers
			});
		} catch (e) {
			return failFromError(e, formData);
		}
		return { done: 'Saved.' };
	}
};
