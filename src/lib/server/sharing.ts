// Sharing an asset with other users (viewer or editor) and handing ownership to someone else.
// Only the owner does either; pages check that with requireAsset(..., 'owner') first.

import { and, eq } from 'drizzle-orm';
import type { Db } from './db/index.ts';
import { assetShares, assets, garagePositions, notificationRoutes, users } from './db/schema.ts';
import { UserError } from './errors.ts';

export type ShareRole = 'viewer' | 'editor';

export function listShares(db: Db, assetId: string) {
	return db
		.select({
			userId: users.id,
			username: users.username,
			displayName: users.displayName,
			role: assetShares.role
		})
		.from(assetShares)
		.innerJoin(users, eq(users.id, assetShares.userId))
		.where(eq(assetShares.assetId, assetId))
		.orderBy(users.displayName)
		.all();
}

/** People the asset could be shared with: active users who are not the owner or already sharing. */
export function shareCandidates(db: Db, assetId: string, ownerId: string) {
	const sharedWith = new Set(listShares(db, assetId).map((s) => s.userId));
	return db
		.select({
			id: users.id,
			displayName: users.displayName,
			username: users.username,
			disabledAt: users.disabledAt
		})
		.from(users)
		.orderBy(users.displayName)
		.all()
		.filter((u) => u.id !== ownerId && !u.disabledAt && !sharedWith.has(u.id));
}

/** Shares with a user, or changes their role if already shared. */
export function shareAsset(
	db: Db,
	assetId: string,
	ownerId: string,
	userId: string,
	role: ShareRole
): void {
	if (userId === ownerId) throw new UserError('You already own this.');
	const target = db.select().from(users).where(eq(users.id, userId)).get();
	if (!target || target.disabledAt) throw new UserError('Pick someone to share with.', 'userId');
	db.insert(assetShares)
		.values({ assetId, userId, role })
		.onConflictDoUpdate({ target: [assetShares.assetId, assetShares.userId], set: { role } })
		.run();
}

/** Stops sharing. Their garage card and reminder settings for it go too. */
export function unshareAsset(db: Db, assetId: string, userId: string): void {
	db.transaction((tx) => {
		tx.delete(assetShares)
			.where(and(eq(assetShares.assetId, assetId), eq(assetShares.userId, userId)))
			.run();
		tx.delete(garagePositions)
			.where(and(eq(garagePositions.assetId, assetId), eq(garagePositions.userId, userId)))
			.run();
		tx.delete(notificationRoutes)
			.where(and(eq(notificationRoutes.assetId, assetId), eq(notificationRoutes.userId, userId)))
			.run();
	});
}

/**
 * Gives the asset to another user. The old owner keeps editor access, so nothing disappears
 * from their garage unexpectedly; the new owner can remove that afterwards.
 */
export function transferOwnership(
	db: Db,
	assetId: string,
	fromUserId: string,
	toUserId: string
): void {
	if (toUserId === fromUserId) throw new UserError('Pick someone else.', 'toUserId');
	const target = db.select().from(users).where(eq(users.id, toUserId)).get();
	if (!target || target.disabledAt) throw new UserError('Pick someone to give it to.', 'toUserId');
	db.transaction((tx) => {
		tx.update(assets).set({ ownerId: toUserId }).where(eq(assets.id, assetId)).run();
		// The new owner no longer needs a share row; the old owner gets one as editor.
		tx.delete(assetShares)
			.where(and(eq(assetShares.assetId, assetId), eq(assetShares.userId, toUserId)))
			.run();
		tx.insert(assetShares)
			.values({ assetId, userId: fromUserId, role: 'editor' })
			.onConflictDoUpdate({
				target: [assetShares.assetId, assetShares.userId],
				set: { role: 'editor' }
			})
			.run();
	});
}
