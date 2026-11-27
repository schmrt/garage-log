// GET /api/v1/assets: the assets the token's user can see, with their due status.
// Add ?include=inactive to list archived and sold ones too.

import { apiUser, respond } from '#lib/server/api/http.ts';
import { listAssetsJson } from '#lib/server/api/v1.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, url }) => {
	const user = apiUser(locals);
	return respond(() =>
		listAssetsJson(getDb(), user, today(), url.searchParams.get('include') === 'inactive')
	);
};
