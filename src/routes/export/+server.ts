// GET /export?scope=asset&asset=<id> | scope=user | scope=instance[&secrets=1]
// Downloads an export zip. One asset needs ownership; the whole instance needs the admin.

import { error } from '@sveltejs/kit';
import { requireAsset } from '#lib/server/access.ts';
import { getConfig } from '#lib/server/config.ts';
import { todayIn } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { fileDownload } from '#lib/server/download.ts';
import { requireAdmin, requireUser } from '#lib/server/guards.ts';
import { writeExportZip, type ExportScope } from '#lib/server/portability/export.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	const user = requireUser(locals);
	const db = getDb();
	const config = getConfig();
	const kind = url.searchParams.get('scope');
	let scope: ExportScope;
	let name: string;
	if (kind === 'asset') {
		const { asset } = requireAsset(db, user.id, url.searchParams.get('asset') ?? '', 'owner');
		scope = { type: 'asset', assetId: asset.id, userId: user.id };
		name = asset.name;
	} else if (kind === 'user') {
		scope = { type: 'user', userId: user.id };
		name = `${user.username}-garage`;
	} else if (kind === 'instance') {
		requireAdmin(locals);
		scope = { type: 'instance', includeSecrets: url.searchParams.get('secrets') === '1' };
		name = 'whole-instance';
	} else {
		error(400, 'Unknown export scope');
	}
	const file = await writeExportZip(db, config.dataDir, scope);
	return fileDownload(file, `garage-log-${name}-${todayIn(config.timeZone)}.zip`, {
		deleteAfter: true
	});
};
