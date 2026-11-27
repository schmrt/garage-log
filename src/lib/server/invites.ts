// Invite links: the admin makes a single-use link, a new person opens it and picks a
// username and password. Only a hash of the link's token is stored.

import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { hashToken, newToken } from './auth/tokens.ts';
import type { Db } from './db/index.ts';
import { invites, users } from './db/schema.ts';
import { UserError } from './errors.ts';
import { nowUtc } from './ids.ts';
import { createUser, type User } from './users.ts';

const INVITE_DAYS = 7;

/** Makes an invite and returns the token. The token is shown once and cannot be recovered. */
export function createInvite(db: Db, createdBy: string, note: string, now = new Date()) {
	const token = newToken();
	const expiresAt = new Date(now.getTime() + INVITE_DAYS * 24 * 60 * 60 * 1000).toISOString();
	db.insert(invites)
		.values({ tokenHash: hashToken(token), createdBy, note, expiresAt })
		.run();
	return { token, expiresAt };
}

/** Unused, unexpired invite for this token, or undefined. */
export function findOpenInvite(db: Db, token: string) {
	return db
		.select()
		.from(invites)
		.where(
			and(
				eq(invites.tokenHash, hashToken(token)),
				isNull(invites.usedAt),
				gt(invites.expiresAt, nowUtc())
			)
		)
		.get();
}

/** Creates the account and marks the invite used, all or nothing. */
export async function acceptInvite(
	db: Db,
	token: string,
	input: { username: string; displayName: string; password: string }
): Promise<User> {
	const invite = findOpenInvite(db, token);
	if (!invite) throw new UserError('This invite link has expired or was already used.');
	const user = await createUser(db, { ...input, role: 'user' });
	const marked = db
		.update(invites)
		.set({ usedAt: nowUtc(), usedBy: user.id })
		.where(and(eq(invites.id, invite.id), isNull(invites.usedAt)))
		.run();
	if (marked.changes === 0) {
		// Someone used the same link at the same moment; undo this account.
		db.delete(users).where(eq(users.id, user.id)).run();
		throw new UserError('This invite link was already used.');
	}
	return user;
}

export function listInvites(db: Db) {
	return db
		.select({
			id: invites.id,
			note: invites.note,
			createdAt: invites.createdAt,
			expiresAt: invites.expiresAt,
			usedAt: invites.usedAt,
			usedByName: users.displayName
		})
		.from(invites)
		.leftJoin(users, eq(users.id, invites.usedBy))
		.orderBy(desc(invites.createdAt))
		.all();
}

export function revokeInvite(db: Db, inviteId: string): void {
	db.delete(invites).where(eq(invites.id, inviteId)).run();
}
