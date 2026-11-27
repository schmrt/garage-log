// POST /account/theme — saves the theme picked in the top bar to the user's preferences.
// Called by the theme toggle with JSON; the toggle also writes a cookie for logged-out pages.

import { error } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { updateTheme } from '#lib/server/users.ts';
import { THEMES, type Theme } from '#lib/theme.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = requireUser(locals);
	const body = (await request.json().catch(() => null)) as { theme?: unknown } | null;
	const theme = body?.theme;
	if (typeof theme !== 'string' || !THEMES.includes(theme as Theme)) error(400, 'Unknown theme');
	updateTheme(getDb(), user.id, theme as Theme);
	return new Response(null, { status: 204 });
};
