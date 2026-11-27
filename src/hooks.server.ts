// Server hooks: code SvelteKit runs at startup (`init`) and around every request (`handle`).
// `handle` decides who is logged in and sends visitors to setup or login when needed.

import { json, redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { authenticateApiToken, bearerToken } from '#lib/server/api/tokens.ts';
import { clearSessionCookie, setSessionCookie } from '#lib/server/auth/cookies.ts';
import { SESSION_COOKIE, validateSession } from '#lib/server/auth/sessions.ts';
import { getConfig } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { isAllowedOrigin } from '#lib/server/origins.ts';
import { startup } from '#lib/server/startup.ts';
import { countUsers, toPublicUser } from '#lib/server/users.ts';
import { parseTheme } from '#lib/theme.ts';

export const init: ServerInit = () => {
	startup();
};

/** Pages anyone may open without logging in. Everything else requires a session. */
function isPublicPath(pathname: string): boolean {
	return (
		pathname === '/login' ||
		pathname === '/setup' ||
		pathname === '/register' ||
		pathname === '/healthz' ||
		// Browsers fetch the manifest without cookies, so it must be readable before login.
		pathname === '/manifest.webmanifest' ||
		pathname.startsWith('/invite/')
	);
}

const MAX_REQUEST_BYTES = 130 * 1024 * 1024;

// Once an account exists setup is finished for good, so stop counting users on every request.
let setupDone = false;

export const handle: Handle = async ({ event, resolve }) => {
	const { pathname } = event.url;

	// Refuse requests addressed to a host name that is not on the allowed list (if one is set).
	// /healthz is exempt so Docker's health check on 127.0.0.1 always works.
	const { allowedOrigins } = getConfig();
	if (pathname !== '/healthz' && !isAllowedOrigin(event.url.origin, allowedOrigins)) {
		return new Response(
			`This address (${event.url.origin}) is not in ALLOWED_ORIGINS. ` +
				`Add it to your .env file, or open the app at one of: ${allowedOrigins.join(', ')}`,
			{ status: 403 }
		);
	}

	// Request size: 130 MB for everything except the streaming import upload. The adapter's own
	// limit is switched off in server.js so that one route can accept large exports.
	if (event.request.body && pathname !== '/import/upload') {
		const header = event.request.headers.get('content-length');
		const length = header === null ? NaN : Number(header);
		if (!Number.isFinite(length))
			return new Response('A Content-Length header is required.', { status: 411 });
		if (length > MAX_REQUEST_BYTES)
			return new Response('That upload is too large (130 MB at most).', { status: 413 });
	}

	const db = getDb();
	if (!setupDone) setupDone = countUsers(db) > 0;

	// The REST API: a Bearer token is the only way in. The session cookie is ignored on purpose,
	// so another website cannot make a logged-in browser call the API on someone's behalf.
	if (pathname.startsWith('/api/')) {
		event.locals.user = null;
		event.locals.sessionToken = null;
		event.locals.theme = 'auto';
		if (!setupDone) return json({ message: 'Finish setup in the browser first.' }, { status: 503 });
		if (pathname !== '/api/v1/openapi.json') {
			const token = bearerToken(event.request.headers.get('authorization'));
			event.locals.user = token ? authenticateApiToken(db, token) : null;
			if (!event.locals.user)
				return json(
					{ message: 'Send a valid personal access token: Authorization: Bearer glt_…' },
					{ status: 401, headers: { 'www-authenticate': 'Bearer' } }
				);
		}
		return resolve(event);
	}

	// Who is this? Look up the session cookie, refreshing it if the session was extended.
	event.locals.user = null;
	event.locals.sessionToken = null;
	const token = event.cookies.get(SESSION_COOKIE);
	if (token) {
		const session = validateSession(db, token);
		if (session) {
			event.locals.user = toPublicUser(session.user);
			event.locals.sessionToken = token;
			if (session.renewed) setSessionCookie(event.cookies, event.url, token, session.expiresAt);
		} else {
			clearSessionCookie(event.cookies, event.url);
		}
	}

	// First run: nothing works until the admin account exists.
	if (!setupDone && pathname !== '/setup' && pathname !== '/healthz') redirect(303, '/setup');

	if (!event.locals.user && !isPublicPath(pathname)) {
		const next = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + event.url.search)}`;
		redirect(303, `/login${next}`);
	}

	// A logged-in user's saved theme wins; otherwise use the cookie the toggle writes.
	event.locals.theme = event.locals.user?.prefTheme ?? parseTheme(event.cookies.get('theme'));

	return resolve(event, {
		transformPageChunk: ({ html }) => html.replaceAll('%garagelog.theme%', event.locals.theme)
	});
};
