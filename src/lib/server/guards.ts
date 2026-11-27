// Small checks used at the top of page loads and form actions.
// hooks.server.ts already ensures someone is logged in on non-public pages.

import { error } from '@sveltejs/kit';
import type { PublicUser } from './users.ts';

/** The logged-in user; throws 401 if somehow there is none (hooks normally prevent that). */
export function requireUser(locals: App.Locals): PublicUser {
	if (!locals.user) error(401, 'Please log in.');
	return locals.user;
}

/** Admin-only pages: user management and instance settings. */
export function requireAdmin(locals: App.Locals): PublicUser {
	const user = requireUser(locals);
	if (user.role !== 'admin') error(403, 'Only the admin can open this page.');
	return user;
}
