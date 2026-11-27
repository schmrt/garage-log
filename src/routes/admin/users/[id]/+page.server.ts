// Admin: manage one user — reset password, change role, disable or enable, delete.
// Deleting asks whether their assets move to someone else or are deleted with them.

import { error, redirect } from '@sveltejs/kit';
import { count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getConfig } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { assets } from '#lib/server/db/schema.ts';
import { failFromError, parseForm } from '#lib/server/forms.ts';
import { requireAdmin } from '#lib/server/guards.ts';
import {
	adminResetPassword,
	deleteUser,
	getUser,
	listUsers,
	passwordField,
	setUserDisabled,
	setUserRole,
	toPublicUser
} from '#lib/server/users.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => {
	const admin = requireAdmin(locals);
	const db = getDb();
	const person = getUser(db, params.id);
	if (!person) error(404, 'Not found');
	const assetCount =
		db.select({ n: count() }).from(assets).where(eq(assets.ownerId, person.id)).get()?.n ?? 0;
	return {
		person: toPublicUser(person),
		isSelf: person.id === admin.id,
		assetCount,
		others: listUsers(db).filter((u) => u.id !== person.id && !u.disabledAt)
	};
};

export const actions: Actions = {
	resetPassword: async ({ request, locals, params }) => {
		requireAdmin(locals);
		const parsed = parseForm(z.object({ password: passwordField }), await request.formData());
		if (!parsed.ok) return parsed.failure;
		await adminResetPassword(getDb(), params.id, parsed.data.password);
		return { done: 'Password changed. They have been logged out everywhere.' };
	},

	role: async ({ request, locals, params }) => {
		const admin = requireAdmin(locals);
		const formData = await request.formData();
		const parsed = parseForm(z.object({ role: z.enum(['admin', 'user']) }), formData);
		if (!parsed.ok) return parsed.failure;
		try {
			setUserRole(getDb(), admin.id, params.id, parsed.data.role);
		} catch (e) {
			return failFromError(e, formData);
		}
		return { done: 'Role updated.' };
	},

	disable: ({ locals, params }) => {
		const admin = requireAdmin(locals);
		try {
			setUserDisabled(getDb(), admin.id, params.id, true);
		} catch (e) {
			return failFromError(e);
		}
		return { done: 'Account disabled and logged out.' };
	},

	enable: ({ locals, params }) => {
		const admin = requireAdmin(locals);
		setUserDisabled(getDb(), admin.id, params.id, false);
		return { done: 'Account enabled.' };
	},

	delete: async ({ request, locals, params }) => {
		const admin = requireAdmin(locals);
		const db = getDb();
		const person = getUser(db, params.id);
		if (!person) error(404, 'Not found');
		const formData = await request.formData();
		const parsed = parseForm(
			z.object({
				confirm: z.literal(person.username, { error: `Type ${person.username} to confirm.` }),
				assetsTo: z.string().min(1, 'Choose what happens to their vehicles.')
			}),
			formData
		);
		if (!parsed.ok) return parsed.failure;
		try {
			deleteUser(
				db,
				getConfig().dataDir,
				admin.id,
				person.id,
				parsed.data.assetsTo === 'delete'
					? { deleteAssets: true }
					: { transferTo: parsed.data.assetsTo }
			);
		} catch (e) {
			return failFromError(e, formData);
		}
		redirect(303, '/admin/users');
	}
};
