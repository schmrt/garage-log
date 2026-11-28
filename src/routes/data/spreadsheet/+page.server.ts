// Spreadsheet import, step 1: upload an .xlsx or .csv and say what it holds and which
// vehicle it is for. Also lists past imports, each of which can be undone.

import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { listGarage } from '#lib/server/assets.ts';
import { getConfig } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { UserError } from '#lib/server/errors.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listImports, readSpreadsheet, undoImport } from '#lib/server/spreadsheet/importer.ts';
import { saveSheetUpload } from '#lib/server/spreadsheet/uploads.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	const assets = [
		...listGarage(db, user.id, { show: 'active' }),
		...listGarage(db, user.id, { show: 'inactive' })
	]
		.filter((c) => c.role !== 'viewer')
		.map((c) => ({ id: c.asset.id, name: c.asset.name }));
	return { assets, imports: listImports(db, user.id), done: url.searchParams.get('done') };
};

export const actions: Actions = {
	upload: async ({ locals, request }) => {
		const user = requireUser(locals);
		const form = await request.formData();
		const file = form.get('file');
		const parsed = z
			.object({
				kind: z.enum(['service', 'expense', 'reading', 'fuel']),
				target: z.string().min(1, 'Choose a vehicle.')
			})
			.safeParse({ kind: form.get('kind'), target: form.get('target') });
		if (!parsed.success) return fail(400, { message: parsed.error.issues[0].message });
		if (!(file instanceof File) || file.size === 0) return fail(400, { message: 'Choose a file.' });
		const bytes = Buffer.from(await file.arrayBuffer());
		try {
			// Read it once now, so a bad file is reported straight away.
			await readSpreadsheet(file.name, bytes);
		} catch (e) {
			if (e instanceof UserError) return fail(400, { message: e.message });
			throw e;
		}
		const assetId = parsed.data.target === 'column' ? null : parsed.data.target;
		const id = saveSheetUpload(user.id, file.name, bytes, parsed.data.kind, assetId);
		redirect(303, `/data/spreadsheet/${id}`);
	},

	undo: async ({ locals, request }) => {
		const user = requireUser(locals);
		const batchId = (await request.formData()).get('batchId');
		if (typeof batchId !== 'string') return fail(400, { message: 'Nothing to undo.' });
		try {
			const removed = undoImport(getDb(), getConfig().dataDir, user.id, batchId);
			return { undone: removed };
		} catch (e) {
			if (e instanceof UserError) return fail(400, { message: e.message });
			throw e;
		}
	}
};
