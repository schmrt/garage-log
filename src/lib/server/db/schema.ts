// Database tables, written as TypeScript. `npm run db:generate` turns changes here
// into a new SQL migration file in /drizzle, which runs automatically at startup.

import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { newId, nowUtc } from '../ids.ts';

// Every table gets these three columns (see Rules in docs/REQUIREMENTS.md).
// The functions fill in values when a row is inserted or updated through Drizzle,
// so callers never have to remember to set them.
function standardColumns() {
	return {
		id: text('id').primaryKey().$defaultFn(newId),
		createdAt: text('created_at').notNull().$defaultFn(nowUtc),
		updatedAt: text('updated_at').notNull().$defaultFn(nowUtc).$onUpdateFn(nowUtc)
	};
}

/**
 * Instance-wide key/value settings, e.g. when the instance was first started.
 * Later phases store admin settings here too. Values are text; callers convert.
 */
export const appSettings = sqliteTable('app_settings', {
	...standardColumns(),
	key: text('key').notNull().unique(),
	value: text('value').notNull()
});
