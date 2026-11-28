// One project card: details, checklist, parts against the budget, links and files. Editors
// change it; after it reaches the done column, ?finish offers to log it as a service record.

import { error, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { requireAsset } from '#lib/server/access.ts';
import { getConfig } from '#lib/server/config.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { PART_STATUSES } from '#lib/server/db/schema.ts';
import { failFromError, field, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import {
	addChecklistItem,
	addLink,
	addPart,
	cardDetails,
	cardSchema,
	deleteCard,
	deleteChecklistItem,
	deleteLink,
	deletePart,
	finishCard,
	finishDefaults,
	finishSchema,
	linkSchema,
	listColumns,
	moveCard,
	partSchema,
	setChecklistDone,
	setPartStatus,
	updateCard
} from '#lib/server/projects.ts';
import { queueAssetCheck } from '#lib/server/notify/scheduler.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import { knownTags } from '#lib/server/search.ts';
import { serviceFormItems } from '#lib/server/service.ts';
import { deleteFromForm, uploadFromForm } from '#lib/server/upload-actions.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	const { role } = requireAsset(db, user.id, params.id, 'viewer');
	const details = cardDetails(db, params.id, params.cardId);
	if (!details) error(404, 'Not found');
	const canEdit = role !== 'viewer';
	// The "log it as a service" form, when asked for and possible.
	const offerFinish =
		canEdit &&
		details.column.isDone &&
		!details.card.serviceRecordId &&
		url.searchParams.has('finish');
	return {
		...details,
		columns: listColumns(db, params.id).map((c) => ({ id: c.id, name: c.name })),
		scheduleItems: serviceFormItems(
			db,
			params.id,
			details.card.scheduleItemId ? [details.card.scheduleItemId] : []
		).map((i) => ({ id: i.id, name: i.name })),
		tagOptions: knownTags(db, user.id),
		finish: offerFinish ? finishDefaults(db, params.id, params.cardId, today()) : null
	};
};

/** Every action: editor check, form check, one change, friendly errors. */
async function run<S extends z.ZodType>(
	locals: App.Locals,
	params: { id: string; cardId: string },
	request: Request,
	schema: S,
	change: (data: z.infer<S>) => unknown
) {
	editableAsset(locals, params.id);
	const formData = await request.formData();
	const parsed = parseForm(schema, formData);
	if (!parsed.ok) return parsed.failure;
	try {
		return change(parsed.data) ?? undefined;
	} catch (e) {
		return failFromError(e, formData);
	}
}

const itemId = z.object({ itemId: z.string() });

export const actions: Actions = {
	save: ({ params, locals, request }) =>
		run(locals, params, request, cardSchema, (d) => {
			updateCard(getDb(), params.id, params.cardId, d);
			return { done: 'Saved.' };
		}),

	move: ({ params, locals, request }) =>
		run(locals, params, request, z.object({ columnId: z.string() }), (d) => {
			const { becameDone } = moveCard(getDb(), params.id, params.cardId, d.columnId);
			if (becameDone) redirect(303, `/assets/${params.id}/projects/${params.cardId}?finish`);
			return { done: 'Moved.' };
		}),

	delete: ({ params, locals }) => {
		editableAsset(locals, params.id);
		deleteCard(getDb(), getConfig().dataDir, params.id, params.cardId);
		redirect(303, `/assets/${params.id}/projects`);
	},

	addChecklist: ({ params, locals, request }) =>
		run(locals, params, request, z.object({ text: field.requiredText('Item', 200) }), (d) =>
			addChecklistItem(getDb(), params.id, params.cardId, d.text)
		),
	toggleChecklist: ({ params, locals, request }) =>
		run(locals, params, request, itemId.extend({ done: field.checkbox() }), (d) =>
			setChecklistDone(getDb(), params.id, params.cardId, d.itemId, d.done)
		),
	deleteChecklist: ({ params, locals, request }) =>
		run(locals, params, request, itemId, (d) =>
			deleteChecklistItem(getDb(), params.id, params.cardId, d.itemId)
		),

	addPart: ({ params, locals, request }) =>
		run(locals, params, request, partSchema, (d) => addPart(getDb(), params.id, params.cardId, d)),
	partStatus: ({ params, locals, request }) =>
		run(
			locals,
			params,
			request,
			z.object({ partId: z.string(), status: z.enum(PART_STATUSES) }),
			(d) => setPartStatus(getDb(), params.id, params.cardId, d.partId, d.status)
		),
	deletePart: ({ params, locals, request }) =>
		run(locals, params, request, z.object({ partId: z.string() }), (d) =>
			deletePart(getDb(), params.id, params.cardId, d.partId)
		),

	addLink: ({ params, locals, request }) =>
		run(locals, params, request, linkSchema, (d) => addLink(getDb(), params.id, params.cardId, d)),
	deleteLink: ({ params, locals, request }) =>
		run(locals, params, request, z.object({ linkId: z.string() }), (d) =>
			deleteLink(getDb(), params.id, params.cardId, d.linkId)
		),

	upload: async ({ request, params, locals }) => {
		editableAsset(locals, params.id);
		if (!cardDetails(getDb(), params.id, params.cardId)) error(404, 'Not found');
		return uploadFromForm(locals, await request.formData(), {
			assetId: params.id,
			projectCardId: params.cardId
		});
	},
	deleteFile: async ({ request, params, locals }) => {
		deleteFromForm(locals, await request.formData(), params.id);
	},

	/** Logs the finished card as a service record, then opens that record. */
	finish: ({ params, locals, request }) =>
		run(locals, params, request, finishSchema, (d) => {
			const user = requireUser(locals);
			const recordId = finishCard(
				getDb(),
				getConfig().dataDir,
				params.id,
				params.cardId,
				user.prefCurrency,
				d
			);
			queueAssetCheck(params.id);
			redirect(303, `/assets/${params.id}/service/${recordId}`);
		})
};
