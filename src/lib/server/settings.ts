// Read and write instance-wide settings stored in the app_settings table.
// Values are plain strings; callers convert numbers and dates themselves.

import { eq } from 'drizzle-orm';
import type { Db } from './db/index.ts';
import { appSettings } from './db/schema.ts';
import { nowUtc } from './ids.ts';

export function getSetting(db: Db, key: string): string | undefined {
	const row = db.select().from(appSettings).where(eq(appSettings.key, key)).get();
	return row?.value;
}

/** Inserts the setting, or updates it if the key already exists. */
export function setSetting(db: Db, key: string, value: string): void {
	db.insert(appSettings)
		.values({ key, value })
		.onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: nowUtc() } })
		.run();
}
