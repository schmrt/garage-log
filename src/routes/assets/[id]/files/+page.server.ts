// Files tab: every file on the asset (its own manuals and photos, plus those on service
// records and expenses), and an upload for files that belong to the asset itself.

import { requireAsset } from '#lib/server/access.ts';
import { listAssetLevel, listForAsset } from '#lib/server/attachments.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { knownTags } from '#lib/server/search.ts';
import { deleteFromForm, uploadFromForm } from '#lib/server/upload-actions.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	const all = listForAsset(db, params.id);
	return {
		own: listAssetLevel(db, params.id),
		onRecords: all.filter((f) => f.serviceRecordId || f.expenseId || f.projectCardId),
		tagOptions: knownTags(db, user.id)
	};
};

export const actions: Actions = {
	upload: async ({ request, params, locals }) => {
		return uploadFromForm(locals, await request.formData(), { assetId: params.id });
	},
	deleteFile: async ({ request, params, locals }) => {
		deleteFromForm(locals, await request.formData(), params.id);
	}
};
