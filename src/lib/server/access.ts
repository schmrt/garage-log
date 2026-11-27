// The one place that decides who may see or change an asset. Every page load, form action
// and file download that touches an asset calls `requireAsset` first. Hiding buttons is not enough.

import { error } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import type { Db } from './db/index.ts';
import { assetShares, assets } from './db/schema.ts';

export type AssetRole = 'owner' | 'editor' | 'viewer';
export type Asset = typeof assets.$inferSelect;

const RANK: Record<AssetRole, number> = { viewer: 1, editor: 2, owner: 3 };

/** True when `role` is at least as strong as `needed` (owner > editor > viewer). */
export function hasRole(role: AssetRole, needed: AssetRole): boolean {
	return RANK[role] >= RANK[needed];
}

/**
 * The user's role on an asset, or null if they have none. Being an instance admin
 * does not count: admins see only their own and shared assets, like everyone else.
 */
export function getAssetRole(
	db: Db,
	userId: string,
	assetId: string
): { asset: Asset; role: AssetRole } | null {
	const asset = db.select().from(assets).where(eq(assets.id, assetId)).get();
	if (!asset) return null;
	if (asset.ownerId === userId) return { asset, role: 'owner' };

	const share = db
		.select()
		.from(assetShares)
		.where(and(eq(assetShares.assetId, assetId), eq(assetShares.userId, userId)))
		.get();
	return share ? { asset, role: share.role } : null;
}

/**
 * Loads an asset the user may act on, or stops the request.
 * No access at all gives 404, so strangers cannot even learn the asset exists.
 * Access that is too weak (a viewer trying to edit) gives 403.
 */
export function requireAsset(
	db: Db,
	userId: string,
	assetId: string,
	needed: AssetRole
): { asset: Asset; role: AssetRole } {
	const found = getAssetRole(db, userId, assetId);
	if (!found) error(404, 'Not found');
	if (!hasRole(found.role, needed)) error(403, 'You do not have permission to do that.');
	return found;
}
