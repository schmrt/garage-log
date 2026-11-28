// Specs tab: the asset's reference sheet. Everyone with access reads it; editors and owners
// add, rename, reorder, pin and delete groups and entries.

import { z } from 'zod';
import { requireAsset } from '#lib/server/access.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, field, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import {
	addEntry,
	addGroup,
	addStarterSpecs,
	deleteEntry,
	deleteGroup,
	entrySchema,
	listSpecs,
	moveEntry,
	moveGroup,
	renameGroup,
	setPinned,
	updateEntry
} from '#lib/server/specs.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	return { groups: listSpecs(db, params.id) };
};

const groupId = z.object({ groupId: z.string() });
const entryId = z.object({ entryId: z.string() });
const direction = z.object({ direction: z.enum(['up', 'down']) });
const dir = (d: 'up' | 'down') => (d === 'up' ? -1 : 1);

/**
 * Every action: check the user may edit, read the form, run one change. A UserError (for
 * example a stale ID) is shown on the page instead of failing.
 */
function act<S extends z.ZodType>(schema: S, run: (assetId: string, data: z.infer<S>) => void) {
	return async ({
		request,
		params,
		locals
	}: {
		request: Request;
		params: { id: string };
		locals: App.Locals;
	}) => {
		const asset = editableAsset(locals, params.id);
		const formData = await request.formData();
		const parsed = parseForm(schema, formData);
		if (!parsed.ok) return parsed.failure;
		try {
			run(asset.id, parsed.data);
		} catch (e) {
			return failFromError(e, formData);
		}
	};
}

export const actions: Actions = {
	starter: ({ params, locals }) => {
		const asset = editableAsset(locals, params.id);
		try {
			addStarterSpecs(getDb(), asset.id, asset.type);
		} catch (e) {
			return failFromError(e);
		}
	},
	addGroup: act(z.object({ name: field.requiredText('Group name', 60) }), (assetId, d) =>
		addGroup(getDb(), assetId, d.name)
	),
	renameGroup: act(groupId.extend({ name: field.requiredText('Group name', 60) }), (assetId, d) =>
		renameGroup(getDb(), assetId, d.groupId, d.name)
	),
	moveGroup: act(groupId.extend(direction.shape), (assetId, d) =>
		moveGroup(getDb(), assetId, d.groupId, dir(d.direction))
	),
	deleteGroup: act(groupId, (assetId, d) => deleteGroup(getDb(), assetId, d.groupId)),
	addEntry: act(groupId.extend(entrySchema.shape), (assetId, d) =>
		addEntry(getDb(), assetId, d.groupId, { label: d.label, value: d.value, note: d.note })
	),
	saveEntry: act(entryId.extend(entrySchema.shape), (assetId, d) =>
		updateEntry(getDb(), assetId, d.entryId, { label: d.label, value: d.value, note: d.note })
	),
	pin: act(entryId.extend({ pinned: field.checkbox() }), (assetId, d) =>
		setPinned(getDb(), assetId, d.entryId, d.pinned)
	),
	moveEntry: act(entryId.extend(direction.shape), (assetId, d) =>
		moveEntry(getDb(), assetId, d.entryId, dir(d.direction))
	),
	deleteEntry: act(entryId, (assetId, d) => deleteEntry(getDb(), assetId, d.entryId))
};
