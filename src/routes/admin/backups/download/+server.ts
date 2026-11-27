// GET /admin/backups/download — builds a full backup (database snapshot + uploads) now and
// downloads it. Admin only.

import path from 'node:path';
import { writeBackupZip } from '#lib/server/backup.ts';
import { getConfig } from '#lib/server/config.ts';
import { todayIn } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { fileDownload } from '#lib/server/download.ts';
import { requireAdmin } from '#lib/server/guards.ts';
import { newId } from '#lib/server/ids.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals }) => {
	requireAdmin(locals);
	const config = getConfig();
	const file = path.join(config.dataDir, 'tmp', `backup-${newId()}.zip`);
	await writeBackupZip(getDb(), config.dataDir, file);
	return fileDownload(file, `garage-log-backup-${todayIn(config.timeZone)}.zip`, {
		deleteAfter: true
	});
};
