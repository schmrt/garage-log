// One maintenance item: its status and history, the edit form, and skip, snooze,
// pause/resume and delete. Viewers can see it; only editors and owners can change it.

import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { requireAsset } from '#lib/server/access.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, field, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import {
	deleteScheduleItem,
	getScheduleItem,
	listScheduleWithDue,
	scheduleItemSchema,
	setScheduleItemActive,
	setScheduleItemMuted,
	skipScheduleItem,
	snoozeScheduleItem,
	updateScheduleItem
} from '#lib/server/schedule.ts';
import { editableAsset, itemToFormValues } from '#lib/server/schedule-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	const found = listScheduleWithDue(db, params.id, today(), { includeInactive: true }).find(
		(x) => x.item.id === params.itemId
	);
	if (!found) error(404, 'Not found');
	return { ...found, values: itemToFormValues(found.item), today: today() };
};

function requireItem(assetId: string, itemId: string) {
	const item = getScheduleItem(getDb(), assetId, itemId);
	if (!item) error(404, 'Not found');
	return item;
}

export const actions: Actions = {
	save: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		requireItem(asset.id, params.itemId);
		const formData = await request.formData();
		const parsed = parseForm(scheduleItemSchema, formData);
		if (!parsed.ok) return parsed.failure;
		try {
			updateScheduleItem(getDb(), asset.id, params.itemId, parsed.data, today());
		} catch (e) {
			return failFromError(e, formData);
		}
		return { done: 'Saved.' };
	},

	skip: ({ params, locals }) => {
		const asset = editableAsset(locals, params.id);
		skipScheduleItem(getDb(), asset.id, requireItem(asset.id, params.itemId).id, today());
		return { done: 'Skipped. Counting starts again from today.' };
	},

	snooze: async ({ request, params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const item = requireItem(asset.id, params.itemId);
		const parsed = parseForm(
			z.object({
				snoozeDays: z.preprocess(
					(v) => (v === '' ? undefined : v),
					z.coerce.number().int().min(1).max(3650).optional()
				),
				snoozeMeter: field.optionalNumber('Distance')
			}),
			await request.formData()
		);
		if (!parsed.ok) return parsed.failure;
		try {
			snoozeScheduleItem(
				getDb(),
				asset.id,
				item.id,
				{ days: parsed.data.snoozeDays ?? null, meter: parsed.data.snoozeMeter ?? null },
				today()
			);
		} catch (e) {
			return failFromError(e);
		}
		return { done: 'Snoozed.' };
	},

	mute: ({ params, locals }) => {
		const asset = editableAsset(locals, params.id);
		setScheduleItemMuted(getDb(), asset.id, requireItem(asset.id, params.itemId).id, true);
		return { done: 'Muted. It still shows as due, but sends no reminders.' };
	},

	unmute: ({ params, locals }) => {
		const asset = editableAsset(locals, params.id);
		setScheduleItemMuted(getDb(), asset.id, requireItem(asset.id, params.itemId).id, false);
		return { done: 'Reminders back on.' };
	},

	pause: ({ params, locals }) => {
		const asset = editableAsset(locals, params.id);
		setScheduleItemActive(getDb(), asset.id, requireItem(asset.id, params.itemId).id, false);
		return { done: 'Paused. It will not show as due until resumed.' };
	},

	resume: ({ params, locals }) => {
		const asset = editableAsset(locals, params.id);
		setScheduleItemActive(getDb(), asset.id, requireItem(asset.id, params.itemId).id, true);
		return { done: 'Resumed.' };
	},

	delete: ({ params, locals }) => {
		const asset = editableAsset(locals, params.id);
		const item = getScheduleItem(getDb(), asset.id, params.itemId);
		if (!item) return fail(404, { message: 'Not found' });
		deleteScheduleItem(getDb(), asset.id, item.id);
		redirect(303, `/assets/${asset.id}/schedule`);
	}
};
