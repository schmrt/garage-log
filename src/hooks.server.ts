// Server hooks: code SvelteKit runs at startup (`init`) and around every request (`handle`).
// Keep this file thin; real work lives in src/lib/server/.

import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { getConfig } from '#lib/server/config.ts';
import { isAllowedOrigin } from '#lib/server/origins.ts';
import { startup } from '#lib/server/startup.ts';
import { parseTheme } from '#lib/theme.ts';

export const init: ServerInit = () => {
	startup();
};

export const handle: Handle = async ({ event, resolve }) => {
	// Refuse requests addressed to a host name that is not on the allowed list (if one is set).
	// /healthz is exempt so Docker's health check on 127.0.0.1 always works.
	const { allowedOrigins } = getConfig();
	if (event.url.pathname !== '/healthz' && !isAllowedOrigin(event.url.origin, allowedOrigins)) {
		return new Response(
			`This address (${event.url.origin}) is not in ALLOWED_ORIGINS. ` +
				`Add it to your .env file, or open the app at one of: ${allowedOrigins.join(', ')}`,
			{ status: 403 }
		);
	}

	// Theme comes from a cookie so the page is drawn in the right colours from the first paint.
	// From Phase 1 a signed-in user's saved preference will take over.
	event.locals.theme = parseTheme(event.cookies.get('theme'));

	return resolve(event, {
		transformPageChunk: ({ html }) => html.replaceAll('%garagelog.theme%', event.locals.theme)
	});
};
