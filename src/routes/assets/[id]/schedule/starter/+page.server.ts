// Starter schedule: a template's items (built-in for this asset type, or one the user saved),
// to untick, adjust and save. Names and units come from the server, so the form cannot alter them.

import { fail, redirect } from '@sveltejs/kit';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { listMeters } from '#lib/server/meters.ts';
import { applyStarter, countScheduleItems, starterOffer } from '#lib/server/schedule.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import { requireUser } from '#lib/server/guards.ts';
import { getTemplate, listTemplates } from '#lib/server/templates.ts';
import type { Asset } from '#lib/server/access.ts';
import type { Db } from '#lib/server/db/index.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * The rows on offer: the saved template named in ?template=, else the built-in one for this
 * type. With no built-in one, the user's first saved template for this type (or any) is used.
 */
function offerFor(db: Db, userId: string, asset: Asset, url: URL) {
	const saved = listTemplates(db, userId);
	const assetMeters = listMeters(db, asset.id);
	const builtIn = starterOffer(asset.type, assetMeters);
	const wanted = url.searchParams.get('template');
	const chosen =
		wanted && wanted !== 'builtin'
			? getTemplate(db, userId, wanted)
			: builtIn.length === 0 && wanted !== 'builtin'
				? (saved.find((t) => t.assetType === asset.type) ?? saved[0])
				: undefined;
	return {
		rows: chosen ? starterOffer(asset.type, assetMeters, chosen.items) : builtIn,
		chosenId: chosen?.id ?? 'builtin',
		hasBuiltIn: builtIn.length > 0,
		// The asset's own type first, so the most likely match is at the top.
		saved: saved
			.map((t) => ({ id: t.id, name: t.name, assetType: t.assetType }))
			.sort((a, b) => Number(b.assetType === asset.type) - Number(a.assetType === asset.type))
	};
}

export const load: PageServerLoad = ({ params, locals, url }) => {
	const asset = editableAsset(locals, params.id);
	const user = requireUser(locals);
	const db = getDb();
	return {
		...offerFor(db, user.id, asset, url),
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
	default: async ({ request, params, locals, url }) => {
		const asset = editableAsset(locals, params.id);
		const user = requireUser(locals);
		const db = getDb();
		const offer = offerFor(db, user.id, asset, url).rows;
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
				timeMonths: timeMonths == null ? null : Math.round(timeMonths),
				partsSpec: row.partsSpec,
				notes: row.notes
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
