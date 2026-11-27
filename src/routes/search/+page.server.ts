// Search across everything the user can see: descriptions, notes, vendors, part numbers,
// tags and file names. Results are grouped by asset and link to the matching record.

import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { search } from '#lib/server/search.ts';
import { assets } from '#lib/server/db/schema.ts';
import { inArray } from 'drizzle-orm';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals);
	const q = (url.searchParams.get('q') ?? '').slice(0, 200);
	const db = getDb();
	const hits = q ? search(db, user.id, q) : [];
	const ids = [...new Set(hits.map((h) => h.assetId))];
	const names = new Map(
		(ids.length
			? db
					.select({ id: assets.id, name: assets.name })
					.from(assets)
					.where(inArray(assets.id, ids))
					.all()
			: []
		).map((a) => [a.id, a.name])
	);
	// Keep the best-ranked asset first, and results in rank order within each asset.
	const groups = ids.map((id) => ({
		assetId: id,
		name: names.get(id) ?? '',
		hits: hits.filter((h) => h.assetId === id)
	}));
	return { q, groups, count: hits.length };
};
