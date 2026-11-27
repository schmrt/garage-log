// Password hashing with Argon2id, using the implementation built into Node's crypto module.
// Hashes are stored in the standard "$argon2id$v=19$m=...,t=...,p=...$salt$hash" text form.

import crypto from 'node:crypto';
import { promisify } from 'node:util';

const argon2 = promisify(crypto.argon2);

// OWASP's recommended minimum for Argon2id: 19 MiB memory, 2 passes, 1 lane.
// Takes roughly 50–100 ms, slow enough to make guessing expensive.
const MEMORY_KIB = 19456;
const PASSES = 2;
const PARALLELISM = 1;
const HASH_BYTES = 32;

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 256;

export async function hashPassword(password: string): Promise<string> {
	const salt = crypto.randomBytes(16);
	const hash = await argon2('argon2id', {
		message: password,
		nonce: salt,
		memory: MEMORY_KIB,
		passes: PASSES,
		parallelism: PARALLELISM,
		tagLength: HASH_BYTES
	});
	return `$argon2id$v=19$m=${MEMORY_KIB},t=${PASSES},p=${PARALLELISM}$${b64(salt)}$${b64(hash)}`;
}

/**
 * True when `password` matches `stored`. Reads the settings from the stored hash,
 * so hashes made with older settings keep working if the constants above change.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/.exec(stored);
	if (!match) return false;
	const [, m, t, p, saltText, hashText] = match;
	const expected = Buffer.from(hashText, 'base64');
	const actual = await argon2('argon2id', {
		message: password,
		nonce: Buffer.from(saltText, 'base64'),
		memory: Number(m),
		passes: Number(t),
		parallelism: Number(p),
		tagLength: expected.length
	});
	// Constant-time comparison so response timing reveals nothing about the hash.
	return crypto.timingSafeEqual(actual, expected);
}

/** A hash of a random password, used to keep login timing the same for unknown usernames. */
let dummyHash: Promise<string> | undefined;
export function getDummyHash(): Promise<string> {
	dummyHash ??= hashPassword(crypto.randomBytes(16).toString('hex'));
	return dummyHash;
}

/** Base64 without "=" padding, as the Argon2 text format expects. */
function b64(bytes: Buffer): string {
	return bytes.toString('base64').replace(/=+$/, '');
}
