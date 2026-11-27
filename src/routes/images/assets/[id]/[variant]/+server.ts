// GET /images/assets/<id>/<card|full> — serves an asset's hero photo after checking access.
// Uploaded files are never publicly addressable; this route is the only way to them.

import fs from 'node:fs';
import { error } from '@sveltejs/kit';
import { requireAsset } from '#lib/server/access.ts';
import { getConfig } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { heroFilePath } from '#lib/server/files.ts';
import { requireUser } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params, locals }) => {
	const user = requireUser(locals);
	if (params.variant !== 'card' && params.variant !== 'full') error(404, 'Not found');
	const { asset } = requireAsset(getDb(), user.id, params.id, 'viewer');
	if (!asset.heroImage) error(404, 'Not found');

	const file = heroFilePath(getConfig().dataDir, asset.id, asset.heroImage, params.variant);
	if (!fs.existsSync(file)) error(404, 'Not found');

	return new Response(fs.readFileSync(file), {
		headers: {
			'content-type': 'image/jpeg',
			// "private": browsers may cache it, shared proxies must not. The ?v= in the URL
			// changes with each new photo, so a long cache time is safe.
			'cache-control': 'private, max-age=31536000, immutable'
		}
	});
};
