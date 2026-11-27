// One fill-up: edit or delete it. Changes flow to its odometer reading and fuel expense, which
// are linked to it; deleting the fill-up deletes both.

import { error, fail, redirect } from '@sveltejs/kit';
import { requireAsset } from '#lib/server/access.ts';
import { getConfig } from '#lib/server/config.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { centsToInput } from '#lib/format.ts';
import { failFromError, parseForm } from '#lib/server/forms.ts';
import {
	deleteFuelEntry,
	fuelCost,
	fuelSchema,
	getFuelEntry,
	updateFuelEntry
} from '#lib/server/fuel.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listMeters } from '#lib/server/meters.ts';
import { queueAssetCheck } from '#lib/server/notify/scheduler.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	const entry = getFuelEntry(db, params.id, params.entryId);
	if (!entry) error(404, 'Not found');
	const cost = fuelCost(db, entry.id);
	return {
		entry,
		expenseId: cost?.id ?? null,
		today: today(),
		distanceMeters: listMeters(db, params.id)
			.filter((m) => m.unit !== 'h')
			.map((m) => ({ id: m.id, name: m.name, unit: m.unit })),
		values: {
			date: entry.date,
			meterId: entry.meterId,
			odometer: String(entry.odometer),
			volume: String(entry.volume),
			volumeUnit: entry.volumeUnit,
			totalCents: cost ? centsToInput(cost.amountCents) : '',
			fullTank: entry.fullTank ? 'on' : '',
			missedPrevious: entry.missedPrevious ? 'on' : '',
			vendor: entry.vendor,
			note: entry.note
		}
	};
};

export const actions: Actions = {
	save: async ({ request, params, locals }) => {
		const user = requireUser(locals);
		const db = getDb();
		requireAsset(db, user.id, params.id, 'editor');
		const formData = await request.formData();
		const parsed = parseForm(fuelSchema, formData);
		if (!parsed.ok) return parsed.failure;
		if (parsed.data.date > today())
			return fail(400, { errors: { date: 'That date is in the future.' }, values: {} });
		try {
			updateFuelEntry(db, params.id, params.entryId, user.prefCurrency, parsed.data);
		} catch (e) {
			return failFromError(e, formData);
		}
		queueAssetCheck(params.id);
		return { done: 'Saved.' };
	},

	delete: ({ params, locals }) => {
		const user = requireUser(locals);
		const db = getDb();
		requireAsset(db, user.id, params.id, 'editor');
		deleteFuelEntry(db, getConfig().dataDir, params.id, params.entryId);
		redirect(303, `/assets/${params.id}/fuel`);
	}
};
