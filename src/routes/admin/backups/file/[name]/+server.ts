// GET /admin/backups/file/<name> — downloads one of the saved backups in DATA_DIR/backups.
// Admin only; the name must be a plain file name listed there.

import fs from 'node:fs';
import path from 'node:path';
import { error } from '@sveltejs/kit';
import { listBackups } from '#lib/server/backup.ts';
import { getConfig } from '#lib/server/config.ts';
import { fileDownload } from '#lib/server/download.ts';
import { requireAdmin } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, params }) => {
	requireAdmin(locals);
	const { backupDir } = getConfig();
	// Only names that are actually listed, so "../" tricks cannot reach other files.
	if (!listBackups(backupDir).some((b) => b.name === params.name)) error(404, 'Not found');
	const file = path.join(backupDir, params.name);
	if (!fs.existsSync(file)) error(404, 'Not found');
	return fileDownload(file, params.name, { deleteAfter: false });
};
