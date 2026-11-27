// Server-side data shared by every page (the layout wraps all of them).
// For now just the theme, which hooks.server.ts read from the cookie.

import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => {
	return { theme: locals.theme };
};
