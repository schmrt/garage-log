// Run a checklist: answer each item pass, fail or not applicable, with an optional note and
// photo, then save it as a dated inspection on the asset (editors and owners).

import { error, fail, redirect } from '@sveltejs/kit';
import { addAttachments } from '#lib/server/attachments.ts';
import { getConfig } from '#lib/server/config.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { UserError } from '#lib/server/errors.ts';
import { parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { readAnswers, runSchema, saveInspection, templatesFor } from '#lib/server/inspections.ts';
import { listMeters } from '#lib/server/meters.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals, url }) => {
	const asset = editableAsset(locals, params.id);
	const db = getDb();
	const templates = templatesFor(db, requireUser(locals).id, asset.type);
	const template = templates.find((t) => t.id === url.searchParams.get('template')) ?? templates[0];
	if (!template) error(404, 'No checklist to run.');
	return {
		template,
		today: today(),
		meterValue: listMeters(db, asset.id)[0]?.currentValue ?? null
	};
};

export const actions: Actions = {
	default: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const formData = await request.formData();
		const parsed = parseForm(runSchema, formData);
		if (!parsed.ok) return parsed.failure;
		if (parsed.data.date > today()) return fail(400, { message: 'That date is in the future.' });
		const db = getDb();
		let saved;
		try {
			saved = saveInspection(db, asset.id, parsed.data, readAnswers(formData));
		} catch (e) {
			if (e instanceof UserError) return fail(400, { message: e.message });
			throw e;
		}
		// Photos are saved after the answers; one that cannot be read is reported, not lost silently.
		let warning = '';
		for (const [i, resultId] of saved.resultIds.entries()) {
			const photo = formData.get(`photo_${i}`);
			if (!(photo instanceof File) || photo.size === 0) continue;
			try {
				await addAttachments(
					db,
					getConfig().dataDir,
					{ assetId: asset.id, inspectionResultId: resultId },
					[{ name: photo.name, bytes: Buffer.from(await photo.arrayBuffer()) }]
				);
			} catch (e) {
				if (!(e instanceof UserError)) throw e;
				warning = `A photo was not saved: ${e.message}`;
			}
		}
		const query = warning ? `?warning=${encodeURIComponent(warning)}` : '';
		redirect(303, `/assets/${asset.id}/inspections/${saved.inspection.id}${query}`);
	}
};
