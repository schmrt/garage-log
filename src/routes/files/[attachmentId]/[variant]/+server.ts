// GET /files/<id>/<original|thumb> — serves a stored file after checking the user may see its
// asset. Uploaded files are never publicly addressable; this route is the only way to them.

import fs from 'node:fs';
import { error } from '@sveltejs/kit';
import { requireAsset } from '#lib/server/access.ts';
import { extensionFor, getAttachment } from '#lib/server/attachments.ts';
import { getConfig } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { attachmentPath } from '#lib/server/files.ts';
import { requireUser } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params, locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	const attachment = getAttachment(db, params.attachmentId);
	if (!attachment) error(404, 'Not found');
	requireAsset(db, user.id, attachment.assetId, 'viewer');

	const thumb = params.variant === 'thumb';
	if (!thumb && params.variant !== 'original') error(404, 'Not found');
	if (thumb && !attachment.hasThumbnail) error(404, 'Not found');
	const file = attachmentPath(
		getConfig().dataDir,
		attachment.assetId,
		attachment.id,
		thumb ? 'thumb' : 'original',
		extensionFor(attachment.mimeType)
	);
	if (!fs.existsSync(file)) error(404, 'Not found');

	// "inline" opens PDFs and images in the browser; ?download asks to save instead.
	const disposition = url.searchParams.has('download') ? 'attachment' : 'inline';
	const name = encodeURIComponent(attachment.fileName);
	return new Response(fs.readFileSync(file), {
		headers: {
			'content-type': thumb ? 'image/jpeg' : attachment.mimeType,
			'content-disposition': `${disposition}; filename*=UTF-8''${name}`,
			'cache-control': 'private, max-age=31536000, immutable',
			// Never let the browser guess a different type for a stored file.
			'x-content-type-options': 'nosniff'
		}
	});
};
