// Admin: list users, create an account directly, and make or revoke invite links.
// Every load and action starts with requireAdmin, so ordinary users get a 403.

import { z } from 'zod';
import { newAccountSchema } from '#lib/server/account-forms.ts';
import { getConfig } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, field, parseForm } from '#lib/server/forms.ts';
import { requireAdmin } from '#lib/server/guards.ts';
import { createInvite, listInvites, revokeInvite } from '#lib/server/invites.ts';
import { createUser, listUsers } from '#lib/server/users.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	requireAdmin(locals);
	const db = getDb();
	return {
		users: listUsers(db),
		invites: listInvites(db),
		registrationOpen: getConfig().registration === 'open'
	};
};

export const actions: Actions = {
	createUser: async ({ request, locals }) => {
		requireAdmin(locals);
		const formData = await request.formData();
		const parsed = parseForm(
			newAccountSchema.and(z.object({ role: z.enum(['admin', 'user']) })),
			formData
		);
		if (!parsed.ok) return parsed.failure;
		try {
			const user = await createUser(getDb(), parsed.data);
			return { created: user.username };
		} catch (e) {
			return failFromError(e, formData);
		}
	},

	invite: async ({ request, locals, url }) => {
		const admin = requireAdmin(locals);
		const parsed = parseForm(z.object({ note: field.text(80) }), await request.formData());
		if (!parsed.ok) return parsed.failure;
		const { token } = createInvite(getDb(), admin.id, parsed.data.note);
		// Use BASE_URL when set, so links sent from a LAN address still point at the tailnet name.
		const origin = getConfig().baseUrl ?? url.origin;
		return { inviteLink: `${origin}/invite/${token}` };
	},

	revokeInvite: async ({ request, locals }) => {
		requireAdmin(locals);
		const parsed = parseForm(z.object({ inviteId: z.string() }), await request.formData());
		if (!parsed.ok) return parsed.failure;
		revokeInvite(getDb(), parsed.data.inviteId);
	}
};
