// Login page: checks username and password, limits repeated failures, starts a session.
// The same message is shown for any failure so it never reveals which usernames exist.

import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { logIn, safeNext } from '#lib/server/account-forms.ts';
import { loginRateLimiter } from '#lib/server/auth/rate-limit.ts';
import { getConfig } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { authenticate } from '#lib/server/users.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user) redirect(303, safeNext(url.searchParams.get('next')));
	return { registrationOpen: getConfig().registration === 'open' };
};

const loginSchema = z.object({
	username: z.string().trim().max(64),
	password: z.string().max(256)
});

export const actions: Actions = {
	default: async ({ request, cookies, url, getClientAddress }) => {
		const formData = await request.formData();
		const parsed = loginSchema.safeParse(Object.fromEntries(formData));
		const username = parsed.success ? parsed.data.username : '';
		const values = { username };
		if (!parsed.success || !username) {
			return fail(400, { values, message: 'Enter your username and password.' });
		}

		const address = getClientAddress();
		const wait = loginRateLimiter.minutesUntilAllowed(address, username);
		if (wait > 0) {
			return fail(429, {
				values,
				message: `Too many failed attempts. Try again in ${wait} minute${wait === 1 ? '' : 's'}.`
			});
		}

		const db = getDb();
		const user = await authenticate(db, username, parsed.data.password);
		if (!user) {
			loginRateLimiter.recordFailure(address, username);
			return fail(400, { values, message: 'That username and password do not match.' });
		}

		loginRateLimiter.recordSuccess(address, username);
		logIn(db, cookies, url, user.id);
		redirect(303, safeNext(url.searchParams.get('next')));
	}
};
