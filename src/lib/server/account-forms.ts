// Shared server side of the "new account" forms (setup, sign-up, invite): validation
// and logging the new user in afterwards.

import type { Cookies } from '@sveltejs/kit';
import { z } from 'zod';
import { setSessionCookie } from './auth/cookies.ts';
import { createSession } from './auth/sessions.ts';
import type { Db } from './db/index.ts';
import { displayNameField, passwordField, usernameField } from './users.ts';

export const newAccountSchema = z
	.object({
		username: usernameField,
		displayName: displayNameField,
		password: passwordField,
		confirmPassword: z.string()
	})
	.refine((v) => v.password === v.confirmPassword, {
		message: 'The passwords do not match.',
		path: ['confirmPassword']
	});

export function logIn(db: Db, cookies: Cookies, url: URL, userId: string): void {
	const { token, expiresAt } = createSession(db, userId);
	setSessionCookie(cookies, url, token, expiresAt);
}

/** Only follow `next` to a page on this site, never to another website. */
export function safeNext(next: string | null): string {
	return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}
