// Loads data for the home page. In Phase 0 that is instance info, which proves
// the database works and survives restarts. The garage screen replaces it in Phase 1.

import { getConfig } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { getInstanceInfo } from '#lib/server/instance.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const info = getInstanceInfo(getDb());
	const { timeZone } = getConfig();

	// Formatted on the server in the server's time zone. Per-user date formats arrive in Phase 1.
	const format = (iso: string) =>
		new Intl.DateTimeFormat(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
			timeZone
		}).format(new Date(iso));

	return {
		firstStarted: format(info.firstStartedAt),
		lastStarted: format(info.lastStartedAt),
		startCount: info.startCount,
		timeZone
	};
};
