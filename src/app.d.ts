// Type declarations SvelteKit reads to know the shape of app-wide objects.
// `Locals` is the per-request data that hooks.server.ts fills in for pages to use.

import type { PublicUser } from '#lib/server/users.ts';
import type { Theme } from '#lib/theme.ts';

declare global {
	namespace App {
		interface Locals {
			/** The logged-in user, or null on public pages. */
			user: PublicUser | null;
			/** The raw session token, needed to keep this session when changing password. */
			sessionToken: string | null;
			theme: Theme;
		}
	}
}

export {};
