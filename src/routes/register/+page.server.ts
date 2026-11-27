// Open sign-up, only when REGISTRATION=open. Off by default: new people normally join
// through an invite link from the admin.

import { error, redirect } from '@sveltejs/kit';
import { logIn, newAccountSchema } from '#lib/server/account-forms.ts';
import { getConfig } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, parseForm } from '#lib/server/forms.ts';
import { createUser } from '#lib/server/users.ts';
import type { Actions, PageServerLoad } from './$types';

function requireOpen() {
	if (getConfig().registration !== 'open') error(404, 'Not found');
}

export const load: PageServerLoad = ({ locals }) => {
	requireOpen();
	if (locals.user) redirect(303, '/');
};

export const actions: Actions = {
	default: async ({ request, cookies, url }) => {
		requireOpen();
		const db = getDb();
		const formData = await request.formData();
		const parsed = parseForm(newAccountSchema, formData);
		if (!parsed.ok) return parsed.failure;

		let userId: string;
		try {
			userId = (await createUser(db, { ...parsed.data, role: 'user' })).id;
		} catch (e) {
			return failFromError(e, formData);
		}
		logIn(db, cookies, url, userId);
		redirect(303, '/');
	}
};
