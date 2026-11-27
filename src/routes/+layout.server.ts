// Server-side data shared by every page (the layout wraps all of them):
// the logged-in user, the theme, and the locale for formatting numbers and dates.

import { localeFromRequest } from '#lib/server/locale.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals, request }) => {
	return {
		user: locals.user,
		theme: locals.theme,
		locale: localeFromRequest(request)
	};
};
