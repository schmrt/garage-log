// Export and import page. Exports are plain download links; the import upload is sent by
// the browser straight to /import/upload and then opens the preview.

import type { PageServerLoad } from './$types';
import { requireUser } from '#lib/server/guards.ts';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals);
	return { isAdmin: user.role === 'admin', imported: url.searchParams.has('imported') };
};
