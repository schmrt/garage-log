// Fuel tab: every fill-up with its cost and economy, the average economy, and a form to add
// one. Shown when the owner switches the fuel log on; editors can add, viewers only read.

import { fail } from '@sveltejs/kit';
import { requireAsset } from '#lib/server/access.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, parseForm } from '#lib/server/forms.ts';
import { createFuelEntry, economyUnitFor, fuelSchema, listFuel } from '#lib/server/fuel.ts';
import { requireUser } from '#lib/server/guards.ts';
import { listMeters } from '#lib/server/meters.ts';
import { queueAssetCheck } from '#lib/server/notify/scheduler.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	const { asset } = requireAsset(db, user.id, params.id, 'viewer');
	const economyUnit = economyUnitFor(user.prefVolumeUnit);
	const { rows, average } = listFuel(db, asset.id, economyUnit);
	return {
		today: today(),
		rows,
		average,
		economyUnit,
		distanceMeters: listMeters(db, asset.id)
			.filter((m) => m.unit !== 'h')
			.map((m) => ({ id: m.id, name: m.name, unit: m.unit }))
	};
};

export const actions: Actions = {
	add: async ({ request, params, locals }) => {
		const user = requireUser(locals);
		const db = getDb();
		requireAsset(db, user.id, params.id, 'editor');
		const formData = await request.formData();
		const parsed = parseForm(fuelSchema, formData);
		if (!parsed.ok) return parsed.failure;
		if (parsed.data.date > today())
			return fail(400, { errors: { date: 'That date is in the future.' }, values: {} });
		try {
			const { warning } = createFuelEntry(db, params.id, user.prefCurrency, parsed.data);
			queueAssetCheck(params.id);
			return { added: true, warning };
		} catch (e) {
			return failFromError(e, formData);
		}
	}
};
