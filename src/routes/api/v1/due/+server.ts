// GET /api/v1/due: everything due soon or overdue across the user's active assets, with
// counts. Meant for a Home Assistant REST sensor reading `overdueCount`.

import { apiUser, respond } from '#lib/server/api/http.ts';
import { listDueJson } from '#lib/server/api/v1.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	const user = apiUser(locals);
	return respond(() => listDueJson(getDb(), user, today()));
};
