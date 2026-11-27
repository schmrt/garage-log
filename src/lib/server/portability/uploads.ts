// Temporary import uploads: where they are kept and who may use them.
// Each upload is DATA_DIR/tmp/import-<id>.zip plus a small .json naming the uploader.

import fs from 'node:fs';
import path from 'node:path';
import { error } from '@sveltejs/kit';
import { getConfig } from '../config.ts';

/** The zip path for an upload, after checking it exists and belongs to this user. */
export function uploadedImport(id: string, userId: string): string {
	if (!/^[0-9a-f-]{36}$/.test(id)) error(404, 'Not found');
	const dir = path.join(getConfig().dataDir, 'tmp');
	const meta = path.join(dir, `import-${id}.json`);
	const zip = path.join(dir, `import-${id}.zip`);
	if (!fs.existsSync(meta) || !fs.existsSync(zip))
		error(404, 'This upload has expired. Upload the file again.');
	const owner = (JSON.parse(fs.readFileSync(meta, 'utf8')) as { userId: string }).userId;
	if (owner !== userId) error(404, 'Not found');
	return zip;
}

export function discardImport(id: string): void {
	const dir = path.join(getConfig().dataDir, 'tmp');
	fs.rmSync(path.join(dir, `import-${id}.zip`), { force: true });
	fs.rmSync(path.join(dir, `import-${id}.json`), { force: true });
}
