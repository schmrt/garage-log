// Projects tab: the asset's Kanban board. Everyone with access reads it; editors and owners
// add cards, move them (drag and drop, or the Move to menu) and manage the columns.

import { z } from 'zod';
import { requireAsset } from '#lib/server/access.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, field, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import {
	addColumn,
	board,
	createCard,
	defaultColumnSet,
	deleteColumn,
	moveCard,
	moveColumn,
	nudgeCard,
	renameColumn,
	saveColumnsAsDefault,
	setDoneColumn,
	setupBoard
} from '#lib/server/projects.ts';
import { editableAsset } from '#lib/server/schedule-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	requireAsset(db, user.id, params.id, 'viewer');
	return { columns: board(db, params.id, today()), defaultSet: defaultColumnSet(db, user.id) };
};

const columnId = z.object({ columnId: z.string() });
const name = z.object({ name: field.requiredText('Name', 40) });

/** Shared shape of every action: editor check, form check, one change, friendly errors. */
async function run<S extends z.ZodType>(
	locals: App.Locals,
	assetId: string,
	request: Request,
	schema: S,
	change: (data: z.infer<S>) => unknown
) {
	editableAsset(locals, assetId);
	const formData = await request.formData();
	const parsed = parseForm(schema, formData);
	if (!parsed.ok) return parsed.failure;
	try {
		return change(parsed.data) ?? undefined;
	} catch (e) {
		return failFromError(e, formData);
	}
}

export const actions: Actions = {
	setup: ({ params, locals, request }) =>
		run(locals, params.id, request, z.object({}), () =>
			setupBoard(getDb(), params.id, requireUser(locals).id)
		),

	addCard: ({ params, locals, request }) =>
		run(
			locals,
			params.id,
			request,
			columnId.extend({ title: field.requiredText('Title', 120) }),
			(d) => {
				createCard(
					getDb(),
					params.id,
					requireUser(locals).prefCurrency,
					{ title: d.title },
					d.columnId
				);
			}
		),

	/** Drag and drop sends a column and position; the Move to menu sends a column only. */
	move: ({ params, locals, request }) =>
		run(
			locals,
			params.id,
			request,
			columnId.extend({
				cardId: z.string(),
				index: z.preprocess(
					(v) => (v === '' ? undefined : v),
					z.coerce.number().int().min(0).optional()
				)
			}),
			(d) => {
				const { becameDone } = moveCard(getDb(), params.id, d.cardId, d.columnId, d.index);
				// Offer to log the finished work; the card page shows the form.
				return becameDone ? { finishCardId: d.cardId } : undefined;
			}
		),

	nudge: ({ params, locals, request }) =>
		run(
			locals,
			params.id,
			request,
			z.object({ cardId: z.string(), direction: z.enum(['up', 'down']) }),
			(d) => nudgeCard(getDb(), params.id, d.cardId, d.direction === 'up' ? -1 : 1)
		),

	addColumn: ({ params, locals, request }) =>
		run(locals, params.id, request, name, (d) => addColumn(getDb(), params.id, d.name)),

	renameColumn: ({ params, locals, request }) =>
		run(locals, params.id, request, columnId.extend(name.shape), (d) =>
			renameColumn(getDb(), params.id, d.columnId, d.name)
		),

	moveColumn: ({ params, locals, request }) =>
		run(locals, params.id, request, columnId.extend({ direction: z.enum(['up', 'down']) }), (d) =>
			moveColumn(getDb(), params.id, d.columnId, d.direction === 'up' ? -1 : 1)
		),

	setDone: ({ params, locals, request }) =>
		run(locals, params.id, request, columnId, (d) =>
			setDoneColumn(getDb(), params.id, d.columnId, new Date().toISOString())
		),

	deleteColumn: ({ params, locals, request }) =>
		run(locals, params.id, request, columnId, (d) => deleteColumn(getDb(), params.id, d.columnId)),

	saveDefault: ({ params, locals, request }) =>
		run(locals, params.id, request, z.object({}), () => {
			saveColumnsAsDefault(getDb(), requireUser(locals).id, params.id);
			return { done: 'Saved as your default columns for new boards.' };
		})
};
