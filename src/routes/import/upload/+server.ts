// PUT /import/upload — receives an export zip as the raw request body and streams it to a
// temporary file (so even a multi-gigabyte export never sits in memory). Returns its upload ID.

import fs from 'node:fs';
import path from 'node:path';
import { error } from '@sveltejs/kit';
import { cleanTmp } from '#lib/server/backup.ts';
import { getConfig } from '#lib/server/config.ts';
import { requireUser } from '#lib/server/guards.ts';
import { newId } from '#lib/server/ids.ts';
import type { RequestHandler } from './$types';

/** Large enough for a whole instance with photos; this route is the only one allowed past 130 MB. */
const IMPORT_MAX_BYTES = 20 * 1024 * 1024 * 1024;

export const PUT: RequestHandler = async ({ request, locals }) => {
	const user = requireUser(locals);
	if (!request.body) error(400, 'No file received.');
	const { dataDir } = getConfig();
	cleanTmp(dataDir);
	const id = newId();
	const dir = path.join(dataDir, 'tmp');
	fs.mkdirSync(dir, { recursive: true });
	const zipPath = path.join(dir, `import-${id}.zip`);
	const out = fs.createWriteStream(zipPath);
	let total = 0;
	try {
		for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
			total += chunk.length;
			if (total > IMPORT_MAX_BYTES) throw new Error('too large');
			if (!out.write(chunk)) await new Promise((resolve) => out.once('drain', resolve));
		}
		await new Promise<void>((resolve, reject) =>
			out.end((err?: Error | null) => (err ? reject(err) : resolve()))
		);
	} catch {
		out.destroy();
		fs.rmSync(zipPath, { force: true });
		error(413, 'The upload failed or was too large.');
	}
	// Remember who uploaded it, so only they can preview and apply it.
	fs.writeFileSync(
		path.join(dir, `import-${id}.json`),
		JSON.stringify({ userId: user.id, bytes: total })
	);
	return Response.json({ id });
};
