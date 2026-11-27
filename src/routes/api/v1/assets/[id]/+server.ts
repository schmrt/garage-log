// GET /api/v1/assets/{id}: one asset with its meters and every schedule item's due status.
// Unknown IDs and assets the user cannot see both answer 404.

import { apiUser, respond } from '#lib/server/api/http.ts';
import { getAssetJson } from '#lib/server/api/v1.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, params }) => {
	const user = apiUser(locals);
	return respond(() => getAssetJson(getDb(), user, params.id, today()));
};
