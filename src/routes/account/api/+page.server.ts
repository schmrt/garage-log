// API tokens: create a personal access token for scripts and Home Assistant, see when each was
// last used, and revoke it. The full token is shown once, right after it is created.

import { z } from 'zod';
import { createApiToken, listApiTokens, revokeApiToken } from '#lib/server/api/tokens.ts';
import { getConfig } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { field, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals);
	return {
		tokens: listApiTokens(getDb(), user.id),
		// The address scripts should call: BASE_URL if set, else the one this page was opened on.
		apiBase: `${getConfig().baseUrl || url.origin}/api/v1`
	};
};

export const actions: Actions = {
	create: async ({ request, locals }) => {
		const user = requireUser(locals);
		const parsed = parseForm(
			z.object({ name: field.requiredText('Name', 60) }),
			await request.formData()
		);
		if (!parsed.ok) return parsed.failure;
		const { token } = createApiToken(getDb(), user.id, parsed.data.name);
		// Returned once to this page and never stored or logged in full.
		return { created: { name: parsed.data.name, token } };
	},

	revoke: async ({ request, locals }) => {
		const user = requireUser(locals);
		const parsed = parseForm(z.object({ tokenId: z.string() }), await request.formData());
		if (!parsed.ok) return parsed.failure;
		revokeApiToken(getDb(), user.id, parsed.data.tokenId);
		return { revoked: true };
	}
};
