// Import preview and confirm. Shows what the uploaded export contains and what importing it
// would add, update or leave alone, before anything is written.

import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { getConfig } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import {
	applyImport,
	ImportError,
	planImport,
	readExport,
	type ImportMode
} from '#lib/server/portability/import.ts';
import { discardImport, uploadedImport } from '#lib/server/portability/uploads.ts';
import type { Actions, PageServerLoad } from './$types';

function modeFrom(value: string | null, isAdmin: boolean, isInstance: boolean): ImportMode {
	if (value === 'copy') return 'copy';
	// A full restore brings back accounts and shares, so it is for the admin and whole-instance files only.
	if (value === 'restore' && isAdmin && isInstance) return 'restore';
	return 'merge';
}

export const load: PageServerLoad = async ({ params, locals, url }) => {
	const user = requireUser(locals);
	const zip = uploadedImport(params.id, user.id);
	try {
		const { manifest, data } = await readExport(zip);
		const isInstance = manifest.scope.type === 'instance';
		const mode = modeFrom(url.searchParams.get('mode'), user.role === 'admin', isInstance);
		const plan = planImport(getDb(), data, { mode, userId: mode === 'restore' ? null : user.id });
		return {
			manifest,
			mode,
			counts: plan.counts,
			canRestore: user.role === 'admin' && isInstance,
			assetNames: (data.assets ?? []).map((a) => String(a.name)),
			problem: null
		};
	} catch (e) {
		if (!(e instanceof ImportError)) throw e;
		return {
			problem: e.message,
			manifest: null,
			mode: 'merge' as const,
			counts: {},
			canRestore: false,
			assetNames: []
		};
	}
};

export const actions: Actions = {
	apply: async ({ params, locals, request }) => {
		const user = requireUser(locals);
		const zip = uploadedImport(params.id, user.id);
		const form = Object.fromEntries(await request.formData());
		const parsed = z.object({ mode: z.string() }).safeParse(form);
		try {
			const { manifest, data } = await readExport(zip);
			const mode = modeFrom(
				parsed.success ? parsed.data.mode : 'merge',
				user.role === 'admin',
				manifest.scope.type === 'instance'
			);
			const userId = mode === 'restore' ? null : user.id;
			const plan = planImport(getDb(), data, { mode, userId });
			await applyImport(getDb(), getConfig().dataDir, zip, plan, userId);
		} catch (e) {
			if (e instanceof ImportError) return fail(400, { message: e.message });
			throw e;
		}
		discardImport(params.id);
		redirect(303, '/data?imported=1');
	},

	cancel: ({ params, locals }) => {
		const user = requireUser(locals);
		uploadedImport(params.id, user.id);
		discardImport(params.id);
		redirect(303, '/data');
	}
};
