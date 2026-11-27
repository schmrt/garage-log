// POST /api/v1/assets/{id}/service: log a service record with one or more items, optional
// meter readings and cost. Completing a schedule item resets it, as on the web form.

import { apiUser, readBody, respond } from '#lib/server/api/http.ts';
import { addServiceJson, serviceBody } from '#lib/server/api/v1.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { queueAssetCheck } from '#lib/server/notify/scheduler.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, params, request }) => {
	const user = apiUser(locals);
	const body = await readBody(request, serviceBody);
	return respond(() => {
		const result = addServiceJson(getDb(), user, params.id, body, today());
		// New mileage or a completed item can change what is due; check without making the caller wait.
		queueAssetCheck(params.id);
		return result;
	}, 201);
};
