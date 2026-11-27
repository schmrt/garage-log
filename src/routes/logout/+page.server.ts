// Logging out: the form on the account page posts here. Deletes the session on the
// server, not just the cookie, so a copied cookie stops working too.

import { redirect } from '@sveltejs/kit';
import { clearSessionCookie } from '#lib/server/auth/cookies.ts';
import { deleteSession } from '#lib/server/auth/sessions.ts';
import { getDb } from '#lib/server/db/index.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	redirect(303, '/account');
};

export const actions: Actions = {
	default: ({ locals, cookies, url }) => {
		if (locals.sessionToken) deleteSession(getDb(), locals.sessionToken);
		clearSessionCookie(cookies, url);
		redirect(303, '/login');
	}
};
