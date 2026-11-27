// Sets and clears the session cookie with the right security flags.
// The Secure flag follows COOKIE_SECURE so plain-HTTP tailnet use still works.

import type { Cookies } from '@sveltejs/kit';
import { getConfig } from '../config.ts';
import { SESSION_COOKIE } from './sessions.ts';

function isSecure(url: URL): boolean {
	const setting = getConfig().cookieSecure;
	if (setting === 'auto') return url.protocol === 'https:';
	return setting === 'true';
}

export function setSessionCookie(cookies: Cookies, url: URL, token: string, expiresAt: Date) {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true, // JavaScript in the page cannot read it.
		sameSite: 'lax', // Not sent on cross-site form posts.
		secure: isSecure(url),
		expires: expiresAt
	});
}

export function clearSessionCookie(cookies: Cookies, url: URL) {
	cookies.delete(SESSION_COOKIE, { path: '/', secure: isSecure(url) });
}
