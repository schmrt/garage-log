// Random tokens for session cookies and invite links, and the hash we store instead.
// Storing only a hash means a copied database cannot be used to log in as anyone.

import crypto from 'node:crypto';

/** 32 random bytes as URL-safe text (43 characters). */
export function newToken(): string {
	return crypto.randomBytes(32).toString('base64url');
}

/** SHA-256 is enough here because tokens are long and random, unlike passwords. */
export function hashToken(token: string): string {
	return crypto.createHash('sha256').update(token).digest('hex');
}
