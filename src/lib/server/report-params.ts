// Reads the reports page's choices (which asset, which period) from the query string and
// works out which assets the user may include. Shared by the page and its CSV download.

import { addMonths } from '../dates.ts';
import { listGarage } from './assets.ts';
import type { Db } from './db/index.ts';

export function reportParams(db: Db, userId: string, url: URL, today: string) {
	const visible = [
		...listGarage(db, userId, { show: 'active' }),
		...listGarage(db, userId, { show: 'inactive' })
	].map((c) => ({ id: c.asset.id, name: c.asset.name }));

	const date = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
	// Default period: the last 12 whole months, including this one.
	const from = date(url.searchParams.get('from')) ?? `${addMonths(today, -11).slice(0, 7)}-01`;
	const to = date(url.searchParams.get('to')) ?? today;
	const requested = url.searchParams.get('asset') ?? '';
	// Only assets the user can see; an unknown ID quietly means "all".
	const asset = visible.some((v) => v.id === requested) ? requested : '';
	return {
		visible,
		from: from <= to ? from : to,
		to,
		asset,
		assetIds: asset ? [asset] : visible.map((v) => v.id)
	};
}
