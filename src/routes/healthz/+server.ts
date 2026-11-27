// GET /healthz — used by Docker's health check. Answers 200 when the database
// responds, 503 otherwise. Needs no login and reveals nothing private.

import { sql } from 'drizzle-orm';
import { APP_VERSION } from '#lib/app-info.ts';
import { getDb } from '#lib/server/db/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () => {
	try {
		getDb().get(sql`SELECT 1`);
		return Response.json({ status: 'ok', version: APP_VERSION });
	} catch {
		return Response.json({ status: 'error' }, { status: 503 });
	}
};
