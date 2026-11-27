// Small helpers shared by the /api/v1 routes: who is calling, reading a JSON body, and turning
// mistakes into JSON errors. Errors always look like {"message": "..."}, as SvelteKit's do.

import { error, json } from '@sveltejs/kit';
import type { z } from 'zod';
import { UserError } from '../errors.ts';
import type { PublicUser } from '../users.ts';

/** The token's user. hooks.server.ts sets it from the Bearer header; there is no cookie login here. */
export function apiUser(locals: App.Locals): PublicUser {
	if (!locals.user) error(401, 'Send a personal access token: Authorization: Bearer glt_…');
	return locals.user;
}

/** Parses and checks a JSON body, answering 400 with the first problem found. */
export async function readBody<S extends z.ZodType>(
	request: Request,
	schema: S
): Promise<z.infer<S>> {
	let raw: unknown;
	try {
		raw = await request.json();
	} catch {
		error(400, 'The body must be JSON (Content-Type: application/json).');
	}
	const result = schema.safeParse(raw);
	if (!result.success) {
		const issue = result.error.issues[0];
		const where = issue.path.length ? `${issue.path.join('.')}: ` : '';
		error(400, `${where}${issue.message}`);
	}
	return result.data;
}

/** Runs the work; a UserError (bad input the caller can fix) becomes a 400 JSON answer. */
export function respond(work: () => unknown, status = 200): Response {
	try {
		return json(work(), { status });
	} catch (e) {
		if (e instanceof UserError) return json({ message: e.message }, { status: 400 });
		throw e;
	}
}
