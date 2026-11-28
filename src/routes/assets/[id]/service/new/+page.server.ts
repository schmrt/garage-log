// Log a service. "Mark done" links here with ?items=<id>,<id> to pre-tick those items.
// Saving adds the readings, the cost (as one expense) and any files; ticked items reset.

import { fail, redirect } from '@sveltejs/kit';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listMeters } from '#lib/server/meters.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import { knownTags } from '#lib/server/search.ts';
import { createServiceRecord, parseServiceForm, serviceFormItems } from '#lib/server/service.ts';
import { initialForNew, initialFromForm } from '#lib/server/service-form.ts';
import { queueAssetCheck } from '#lib/server/notify/scheduler.ts';
import { uploadFromForm } from '#lib/server/upload-actions.ts';
import { specsForItems } from '#lib/server/specs.ts';
import type { Actions, PageServerLoad } from './$types';

/** "?work=Replace wiper blades" (from a failed inspection item) fills the first free-text row. */
function withWork(initial: ReturnType<typeof initialForNew>, work: string | null) {
	if (!work) return initial;
	const text = work.slice(0, 200);
	return {
		...initial,
		other: [
			{ ...(initial.other[0] ?? { type: 'repair', parts: '' }), description: text, type: 'repair' }
		]
	};
}

export const load: PageServerLoad = ({ params, locals, url }) => {
	const asset = editableAsset(locals, params.id);
	const db = getDb();
	const items = serviceFormItems(db, asset.id);
	const ticked = (url.searchParams.get('items') ?? '').split(',').filter(Boolean);
	return {
		today: today(),
		items,
		initial: withWork(
			initialForNew(today(), ticked, items, listMeters(db, asset.id)),
			url.searchParams.get('work')
		),
		tagOptions: knownTags(db, requireUser(locals).id),
		// Specs linked to the pre-ticked items, shown above the form while the work is logged.
		specs: [...specsForItems(db, ticked).entries()].map(([itemId, entries]) => ({
			itemName: items.find((i) => i.id === itemId)?.name ?? '',
			entries
		}))
	};
};

export const actions: Actions = {
	default: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const user = requireUser(locals);
		const db = getDb();
		const formData = await request.formData();
		const parsed = parseServiceForm(
			formData,
			listMeters(db, asset.id),
			serviceFormItems(db, asset.id),
			today()
		);
		if (!parsed.ok) return fail(400, { errors: parsed.errors, initial: initialFromForm(formData) });
		const { record, warnings } = createServiceRecord(db, asset.id, parsed.data, user.prefCurrency);

		// Files are saved after the record; a bad file is reported on the record's page.
		const hasFiles = formData.getAll('files').some((f) => f instanceof File && f.size > 0);
		if (hasFiles) {
			const result = await uploadFromForm(locals, formData, {
				assetId: asset.id,
				serviceRecordId: record.id
			});
			if ('uploadError' in result) warnings.push(`Files were not saved: ${result.uploadError}`);
		}
		queueAssetCheck(asset.id);
		const query = warnings.length > 0 ? `?warning=${encodeURIComponent(warnings.join(' '))}` : '';
		redirect(303, `/assets/${asset.id}/service/${record.id}${query}`);
	}
};
