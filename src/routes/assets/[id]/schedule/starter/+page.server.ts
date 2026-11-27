// Starter schedule: the template items for this asset type, for the user to untick, adjust
// and save. Names and units come from the server's template, not the form, so they cannot be altered.

import { fail, redirect } from '@sveltejs/kit';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { listMeters } from '#lib/server/meters.ts';
import { applyStarter, countScheduleItems, starterOffer } from '#lib/server/schedule.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals, url }) => {
	const asset = editableAsset(locals, params.id);
	const db = getDb();
	return {
		rows: starterOffer(asset.type, listMeters(db, asset.id)),
		existingCount: countScheduleItems(db, asset.id),
		// Arriving straight from "Add vehicle" shows a slightly different heading.
		justAdded: url.searchParams.has('new')
	};
};

/** "" → null; otherwise a positive number, or NaN to flag an error. */
function readNumber(raw: FormDataEntryValue | null): number | null {
	if (typeof raw !== 'string' || raw.trim() === '') return null;
	const n = Number(raw.replace(/[,\s]/g, ''));
	return Number.isFinite(n) && n > 0 ? n : NaN;
}

export const actions: Actions = {
	default: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const db = getDb();
		const offer = starterOffer(asset.type, listMeters(db, asset.id));
		const formData = await request.formData();

		const kept = [];
		for (const [i, row] of offer.entries()) {
			if (formData.get(`keep_${i}`) !== 'on') continue;
			const meterInterval = row.meterUnit ? readNumber(formData.get(`meter_${i}`)) : null;
			const timeMonths = readNumber(formData.get(`months_${i}`));
			if (Number.isNaN(meterInterval) || Number.isNaN(timeMonths)) {
				return fail(400, { message: `Check the numbers for "${row.name}".` });
			}
			if (meterInterval == null && timeMonths == null) {
				return fail(400, { message: `"${row.name}" needs at least one interval, or untick it.` });
			}
			kept.push({
				name: row.name,
				category: row.category,
				meterUnit: meterInterval == null ? null : row.meterUnit,
				meterInterval,
				timeMonths: timeMonths == null ? null : Math.round(timeMonths)
			});
		}
		const hoursStart = readNumber(formData.get('hoursStart')) ?? 0;
		applyStarter(
			db,
			asset.id,
			asset.type,
			kept,
			{ hoursMeterStart: Number.isNaN(hoursStart) ? 0 : hoursStart },
			today()
		);
		redirect(303, `/assets/${asset.id}`);
	}
};
