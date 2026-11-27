// Type declarations SvelteKit reads to know the shape of app-wide objects.
// `Locals` is the per-request data that hooks.server.ts fills in for pages to use.

import type { Theme } from '#lib/theme.ts';

declare global {
	namespace App {
		interface Locals {
			theme: Theme;
		}
	}
}

export {};
