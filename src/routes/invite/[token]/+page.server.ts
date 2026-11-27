// Accepting an invite link: [token] in the folder name means the last part of the URL
// arrives as `params.token`. A valid token lets the visitor create their account once.

import { redirect } from '@sveltejs/kit';
import { logIn, newAccountSchema } from '#lib/server/account-forms.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, parseForm } from '#lib/server/forms.ts';
import { acceptInvite, findOpenInvite } from '#lib/server/invites.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	if (locals.user) redirect(303, '/');
	return { valid: Boolean(findOpenInvite(getDb(), params.token)) };
};

export const actions: Actions = {
	default: async ({ request, params, cookies, url }) => {
		const db = getDb();
		const formData = await request.formData();
		const parsed = parseForm(newAccountSchema, formData);
		if (!parsed.ok) return parsed.failure;

		let userId: string;
		try {
			userId = (await acceptInvite(db, params.token, parsed.data)).id;
		} catch (e) {
			return failFromError(e, formData);
		}
		logIn(db, cookies, url, userId);
		redirect(303, '/');
	}
};
