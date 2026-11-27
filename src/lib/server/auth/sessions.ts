// Server-side login sessions: create one at login, look it up on each request, delete at logout.
// The browser holds only a random token in an httpOnly cookie.

import { and, eq, lt, ne } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import { sessions, users } from '../db/schema.ts';
import { nowUtc } from '../ids.ts';
import { hashToken, newToken } from './tokens.ts';

export const SESSION_COOKIE = 'session';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Sessions last 30 days and are extended while in use, so regular users stay logged in. */
export const SESSION_DAYS = 30;
const RENEW_WHEN_DAYS_LEFT = 15;

export type SessionUser = typeof users.$inferSelect;

export function createSession(db: Db, userId: string, now = new Date()) {
	const token = newToken();
	const expiresAt = new Date(now.getTime() + SESSION_DAYS * DAY_MS);
	db.insert(sessions)
		.values({ tokenHash: hashToken(token), userId, expiresAt: expiresAt.toISOString() })
		.run();
	return { token, expiresAt };
}

/**
 * Finds the user for a session token. Returns null for unknown, expired or disabled.
 * If the session is past the halfway point, pushes the expiry forward and says so,
 * so the caller can refresh the cookie too.
 */
export function validateSession(
	db: Db,
	token: string,
	now = new Date()
): { user: SessionUser; expiresAt: Date; renewed: boolean } | null {
	const tokenHash = hashToken(token);
	const row = db
		.select({ session: sessions, user: users })
		.from(sessions)
		.innerJoin(users, eq(users.id, sessions.userId))
		.where(eq(sessions.tokenHash, tokenHash))
		.get();
	if (!row) return null;

	let expiresAt = new Date(row.session.expiresAt);
	if (expiresAt <= now || row.user.disabledAt) {
		db.delete(sessions).where(eq(sessions.id, row.session.id)).run();
		return null;
	}

	let renewed = false;
	if (expiresAt.getTime() - now.getTime() < RENEW_WHEN_DAYS_LEFT * DAY_MS) {
		expiresAt = new Date(now.getTime() + SESSION_DAYS * DAY_MS);
		db.update(sessions)
			.set({ expiresAt: expiresAt.toISOString() })
			.where(eq(sessions.id, row.session.id))
			.run();
		renewed = true;
	}
	return { user: row.user, expiresAt, renewed };
}

export function deleteSession(db: Db, token: string): void {
	db.delete(sessions)
		.where(eq(sessions.tokenHash, hashToken(token)))
		.run();
}

/** Logs a user out everywhere, optionally keeping the session they are using now. */
export function deleteUserSessions(db: Db, userId: string, exceptToken?: string): void {
	const condition = exceptToken
		? and(eq(sessions.userId, userId), ne(sessions.tokenHash, hashToken(exceptToken)))
		: eq(sessions.userId, userId);
	db.delete(sessions).where(condition).run();
}

/** Removes expired sessions; called at startup so the table does not grow forever. */
export function deleteExpiredSessions(db: Db): void {
	db.delete(sessions).where(lt(sessions.expiresAt, nowUtc())).run();
}
