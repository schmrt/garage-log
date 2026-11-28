// One component: its lifetime use, cost per mile or hour, and installation history. Editors
// install it (here or on another vehicle they can edit), remove it, retire it, edit or delete it.

import { error, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { requireAsset } from '#lib/server/access.ts';
import { listGarage } from '#lib/server/assets.ts';
import {
	componentDetails,
	componentSchema,
	deleteComponent,
	installComponent,
	movementSchema,
	removeComponent,
	updateComponent
} from '#lib/server/components.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { queueAssetCheck } from '#lib/server/notify/scheduler.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	const details = componentDetails(db, params.id, params.componentId, today());
	if (!details) error(404, 'Not found');
	// Where it can be installed: active vehicles this user may edit.
	const targets = listGarage(db, user.id, { show: 'active' })
		.filter((c) => c.role !== 'viewer')
		.map((c) => ({ id: c.asset.id, name: c.asset.name }));
	const names = new Map(
		[
			...listGarage(db, user.id, { show: 'active' }),
			...listGarage(db, user.id, { show: 'inactive' })
		].map((c) => [c.asset.id, c.asset.name])
	);
	return {
		...details,
		today: today(),
		targets,
		installations: details.installations.map((i) => ({
			...i,
			assetName: names.get(i.assetId) ?? 'another vehicle'
		}))
	};
};

export const actions: Actions = {
	save: async ({ request, params, locals }) => {
		editableAsset(locals, params.id);
		const formData = await request.formData();
		const parsed = parseForm(componentSchema, formData);
		if (!parsed.ok) return parsed.failure;
		try {
			updateComponent(getDb(), params.id, params.componentId, parsed.data);
		} catch (e) {
			return failFromError(e, formData);
		}
		return { done: 'Saved.' };
	},

	/** Installs it on the chosen vehicle; the user must be able to edit that one too. */
	install: async ({ request, params, locals }) => {
		editableAsset(locals, params.id);
		const user = requireUser(locals);
		const formData = await request.formData();
		const parsed = parseForm(movementSchema.extend({ targetAssetId: z.string() }), formData);
		if (!parsed.ok) return parsed.failure;
		const db = getDb();
		requireAsset(db, user.id, parsed.data.targetAssetId, 'editor');
		try {
			installComponent(
				db,
				params.id,
				params.componentId,
				parsed.data.targetAssetId,
				parsed.data,
				user.prefCurrency
			);
		} catch (e) {
			return failFromError(e, formData);
		}
		queueAssetCheck(parsed.data.targetAssetId);
		// It now lives on the target vehicle's Components tab.
		redirect(303, `/assets/${parsed.data.targetAssetId}/components/${params.componentId}`);
	},

	remove: async ({ request, params, locals }) => {
		editableAsset(locals, params.id);
		const formData = await request.formData();
		const parsed = parseForm(movementSchema.extend({ retire: z.string().optional() }), formData);
		if (!parsed.ok) return parsed.failure;
		try {
			removeComponent(
				getDb(),
				params.id,
				params.componentId,
				parsed.data,
				parsed.data.retire === 'on',
				requireUser(locals).prefCurrency
			);
		} catch (e) {
			return failFromError(e, formData);
		}
		queueAssetCheck(params.id);
		return { done: parsed.data.retire === 'on' ? 'Retired.' : 'Moved to the shelf.' };
	},

	delete: ({ params, locals }) => {
		editableAsset(locals, params.id);
		deleteComponent(getDb(), params.id, params.componentId);
		redirect(303, `/assets/${params.id}/components`);
	}
};
