// Personal access tokens for the REST API. The token is shown once when created; only its
// SHA-256 hash is stored, like session cookies. A token acts as its user, nothing more.

import { and, desc, eq } from 'drizzle-orm';
import { newToken, hashToken } from '../auth/tokens.ts';
import type { Db } from '../db/index.ts';
import { apiTokens, users } from '../db/schema.ts';
import { nowUtc } from '../ids.ts';
import { toPublicUser, type PublicUser } from '../users.ts';

/** Every token starts with this, so one pasted into the wrong place is easy to recognise. */
export const TOKEN_PREFIX = 'glt_';

export type SafeToken = {
	id: string;
	name: string;
	prefix: string;
	createdAt: string;
	lastUsedAt: string | null;
};

/** Creates a token and returns it in full. This is the only time the full token exists. */
export function createApiToken(
	db: Db,
	userId: string,
	name: string
): { token: string; id: string } {
	const token = `${TOKEN_PREFIX}${newToken()}`;
	const row = db
		.insert(apiTokens)
		.values({ userId, name, tokenHash: hashToken(token), prefix: token.slice(0, 10) })
		.returning({ id: apiTokens.id })
		.get();
	return { token, id: row.id };
}

export function listApiTokens(db: Db, userId: string): SafeToken[] {
	return db
		.select({
			id: apiTokens.id,
			name: apiTokens.name,
			prefix: apiTokens.prefix,
			createdAt: apiTokens.createdAt,
			lastUsedAt: apiTokens.lastUsedAt
		})
		.from(apiTokens)
		.where(eq(apiTokens.userId, userId))
		.orderBy(desc(apiTokens.createdAt))
		.all();
}

export function revokeApiToken(db: Db, userId: string, tokenId: string): void {
	db.delete(apiTokens)
		.where(and(eq(apiTokens.id, tokenId), eq(apiTokens.userId, userId)))
		.run();
}

/**
 * The user a token belongs to, or null for an unknown token or a disabled account.
 * "Last used" is updated at most once a minute, so a busy sensor does not write constantly.
 */
export function authenticateApiToken(db: Db, token: string, now = new Date()): PublicUser | null {
	if (!token.startsWith(TOKEN_PREFIX)) return null;
	const row = db
		.select({ token: apiTokens, user: users })
		.from(apiTokens)
		.innerJoin(users, eq(users.id, apiTokens.userId))
		.where(eq(apiTokens.tokenHash, hashToken(token)))
		.get();
	if (!row || row.user.disabledAt) return null;
	const last = row.token.lastUsedAt ? Date.parse(row.token.lastUsedAt) : 0;
	if (now.getTime() - last > 60_000)
		db.update(apiTokens).set({ lastUsedAt: nowUtc() }).where(eq(apiTokens.id, row.token.id)).run();
	return toPublicUser(row.user);
}

/** The token from an "Authorization: Bearer …" header, or null. */
export function bearerToken(header: string | null): string | null {
	const match = header ? /^Bearer\s+(\S+)\s*$/i.exec(header) : null;
	return match ? match[1] : null;
}
