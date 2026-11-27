// Settings for drizzle-kit, the command-line tool that writes migration files.
// Run `npm run db:generate` after changing src/lib/server/db/schema.ts.

import { defineConfig } from 'drizzle-kit';

export default defineConfig({
	dialect: 'sqlite',
	schema: './src/lib/server/db/schema.ts',
	out: './drizzle',
	// Only used by `npm run db:studio` to browse a local database.
	dbCredentials: { url: `${process.env.DATA_DIR ?? './data'}/garage-log.db` }
});
