// The user's own account page: display name and preferences, password change.
// Each form posts to a named action, e.g. <form action="?/password">.

import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import {
	changeOwnPassword,
	passwordField,
	preferencesSchema,
	updatePreferences
} from '#lib/server/users.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	return { account: requireUser(locals) };
};

const passwordSchema = z
	.object({
		currentPassword: z.string().min(1, 'Enter your current password.'),
		newPassword: passwordField,
		confirmPassword: z.string()
	})
	.refine((v) => v.newPassword === v.confirmPassword, {
		message: 'The passwords do not match.',
		path: ['confirmPassword']
	});

export const actions: Actions = {
	preferences: async ({ request, locals }) => {
		const user = requireUser(locals);
		const parsed = parseForm(preferencesSchema, await request.formData());
		if (!parsed.ok) return parsed.failure;
		updatePreferences(getDb(), user.id, parsed.data);
		return { saved: 'preferences' };
	},

	password: async ({ request, locals }) => {
		const user = requireUser(locals);
		const formData = await request.formData();
		const parsed = parseForm(passwordSchema, formData);
		if (!parsed.ok) return parsed.failure;
		if (!locals.sessionToken) return fail(401, { message: 'Please log in again.' });
		try {
			await changeOwnPassword(
				getDb(),
				user.id,
				parsed.data.currentPassword,
				parsed.data.newPassword,
				locals.sessionToken
			);
		} catch (e) {
			return failFromError(e, formData);
		}
		return { saved: 'password' };
	}
};
