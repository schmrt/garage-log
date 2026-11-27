// Garage (home screen): a card for every asset the user owns or has been shared,
// in the order the user arranged. Archived and sold assets sit behind a filter.

import { z } from 'zod';
import { listGarage, moveInGarage, setGarageOrder } from '#lib/server/assets.ts';
import { getDb } from '#lib/server/db/index.ts';
import { parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals);
	const show = url.searchParams.get('show') === 'inactive' ? 'inactive' : 'active';
	return { show, cards: listGarage(getDb(), user.id, { show }) } as const;
};

/** The IDs of the user's active cards in their current order. */
function currentOrder(userId: string): string[] {
	return listGarage(getDb(), userId, { show: 'active' }).map((card) => card.asset.id);
}

export const actions: Actions = {
	/** One step up or down, from the Arrange buttons (works on touch screens and without JS). */
	move: async ({ request, locals }) => {
		const user = requireUser(locals);
		const parsed = parseForm(
			z.object({ assetId: z.string(), direction: z.enum(['up', 'down']) }),
			await request.formData()
		);
		if (!parsed.ok) return parsed.failure;
		moveInGarage(
			getDb(),
			user.id,
			currentOrder(user.id),
			parsed.data.assetId,
			parsed.data.direction
		);
	},

	/** A whole new order, from drag and drop on desktop. Unknown IDs are ignored. */
	reorder: async ({ request, locals }) => {
		const user = requireUser(locals);
		const parsed = parseForm(z.object({ order: z.string() }), await request.formData());
		if (!parsed.ok) return parsed.failure;
		const visible = new Set(currentOrder(user.id));
		const ids = parsed.data.order.split(',').filter((id) => visible.has(id));
		setGarageOrder(getDb(), user.id, ids);
	}
};
