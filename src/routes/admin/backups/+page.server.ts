// Admin: backups. Download a full backup now, switch the nightly backup on or off, and see
// (and download) the backups kept in DATA_DIR/backups.

import { getConfig } from '#lib/server/config.ts';
import { listBackups } from '#lib/server/backup.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireAdmin } from '#lib/server/guards.ts';
import { getSetting, setSetting } from '#lib/server/settings.ts';
import { NIGHTLY_BACKUP_KEY } from '#lib/server/notify/scheduler.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	requireAdmin(locals);
	const config = getConfig();
	return {
		nightly: getSetting(getDb(), NIGHTLY_BACKUP_KEY) === 'on',
		keep: config.backupRetention,
		timeZone: config.timeZone,
		backups: listBackups(config.backupDir)
	};
};

export const actions: Actions = {
	nightly: async ({ locals, request }) => {
		requireAdmin(locals);
		const on = (await request.formData()).get('nightly') === 'on';
		setSetting(getDb(), NIGHTLY_BACKUP_KEY, on ? 'on' : 'off');
		return { done: on ? 'Nightly backups switched on.' : 'Nightly backups switched off.' };
	}
};
