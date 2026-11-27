// First-run setup: creates the admin account. Closed for good once any account exists.
// `load` runs before the page is shown; `actions.default` runs when the form is submitted.

import { redirect } from '@sveltejs/kit';
import { logIn, newAccountSchema } from '#lib/server/account-forms.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, parseForm } from '#lib/server/forms.ts';
import { countUsers, createFirstAdmin } from '#lib/server/users.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	if (countUsers(getDb()) > 0) redirect(303, '/login');
};

export const actions: Actions = {
	default: async ({ request, cookies, url }) => {
		const db = getDb();
		const formData = await request.formData();
		const parsed = parseForm(newAccountSchema, formData);
		if (!parsed.ok) return parsed.failure;

		let userId: string;
		try {
			const user = await createFirstAdmin(db, parsed.data);
			userId = user.id;
		} catch (error) {
			return failFromError(error, formData);
		}
		logIn(db, cookies, url, userId);
		redirect(303, '/');
	}
};
