// POST /api/v1/assets/{id}/readings: add a meter reading, e.g. from a script that posts
// mileage. Body: {"value": 48250} plus optional date, meterId and note. Editors and owners only.

import { apiUser, readBody, respond } from '#lib/server/api/http.ts';
import { addReadingJson, readingBody } from '#lib/server/api/v1.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { queueAssetCheck } from '#lib/server/notify/scheduler.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, params, request }) => {
	const user = apiUser(locals);
	const body = await readBody(request, readingBody);
	return respond(() => {
		const result = addReadingJson(getDb(), user, params.id, body, today());
		// New mileage or a completed item can change what is due; check without making the caller wait.
		queueAssetCheck(params.id);
		return result;
	}, 201);
};
