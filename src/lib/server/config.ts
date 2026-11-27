// Reads and checks every environment variable the app uses, in one place.
// Other modules import `getConfig()` instead of touching process.env directly.

import path from 'node:path';
import { z } from 'zod';

// The schema doubles as documentation: each variable, its allowed values and its default.
// Empty strings are treated as "not set" so a blank line in .env falls back to the default.
const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value);

const envSchema = z.object({
	DATA_DIR: z.preprocess(emptyToUndefined, z.string().default('./data')),

	// Comma-separated list such as "http://garage:3000,https://garage.tail1234.ts.net".
	// Empty means any host name is accepted (SvelteKit still blocks cross-site form posts).
	ALLOWED_ORIGINS: z.preprocess(emptyToUndefined, z.string().default('')),

	// Public address used in links inside Discord messages. Optional.
	BASE_URL: z.preprocess(emptyToUndefined, z.url().optional()),

	// Time zone for the daily reminder job. Node reads TZ itself; we only report it.
	TZ: z.preprocess(emptyToUndefined, z.string().optional()),

	// "invite" (default): only invite links or the admin can add users. "open": anyone can sign up.
	REGISTRATION: z.preprocess(emptyToUndefined, z.enum(['invite', 'open']).default('invite')),

	// "auto" (default): mark the session cookie Secure only when the request arrived over HTTPS.
	COOKIE_SECURE: z.preprocess(emptyToUndefined, z.enum(['auto', 'true', 'false']).default('auto')),

	// Local time of the daily reminder check, 24-hour "HH:MM" in the TZ time zone.
	NOTIFY_TIME: z.preprocess(
		emptyToUndefined,
		z
			.string()
			.regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:MM, e.g. 08:00')
			.default('08:00')
	),

	// How many backup copies to keep (nightly backups and pre-migration backups each keep this many).
	BACKUP_RETENTION: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(7))
});

export type Config = {
	dataDir: string;
	databaseFile: string;
	backupDir: string;
	allowedOrigins: string[];
	baseUrl: string | undefined;
	timeZone: string;
	registration: 'invite' | 'open';
	cookieSecure: 'auto' | 'true' | 'false';
	backupRetention: number;
	notifyTime: string;
};

/**
 * Turns raw environment variables into a checked Config object.
 * Throws with a readable message listing every bad variable, so a typo in .env
 * stops the app at startup instead of causing odd behaviour later.
 */
export function parseConfig(env: Record<string, string | undefined>): Config {
	const result = envSchema.safeParse(env);
	if (!result.success) {
		const problems = result.error.issues
			.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
			.join('\n');
		throw new Error(`Invalid environment configuration:\n${problems}`);
	}
	const e = result.data;
	const dataDir = path.resolve(e.DATA_DIR);

	return {
		dataDir,
		databaseFile: path.join(dataDir, 'garage-log.db'),
		backupDir: path.join(dataDir, 'backups'),
		allowedOrigins: e.ALLOWED_ORIGINS.split(',')
			.map((origin) => origin.trim().replace(/\/+$/, ''))
			.filter((origin) => origin !== ''),
		baseUrl: e.BASE_URL?.replace(/\/+$/, ''),
		timeZone: e.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
		registration: e.REGISTRATION,
		cookieSecure: e.COOKIE_SECURE,
		backupRetention: e.BACKUP_RETENTION,
		notifyTime: e.NOTIFY_TIME
	};
}

let cached: Config | undefined;

/** The app's configuration, read from process.env the first time it is needed. */
export function getConfig(): Config {
	cached ??= parseConfig(process.env);
	return cached;
}
