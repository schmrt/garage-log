// Decides which addresses the app may be opened from (ALLOWED_ORIGINS).
// Used by src/hooks.server.ts on every request.

/**
 * True when `origin` (e.g. "http://garage:3000") is in the allowed list.
 * An empty list allows everything: SvelteKit's own check still rejects form
 * posts that come from a different site, so this list is an extra guard.
 */
export function isAllowedOrigin(origin: string, allowedOrigins: string[]): boolean {
	if (allowedOrigins.length === 0) return true;
	// Origins are case-insensitive in the scheme and host part.
	const wanted = origin.toLowerCase();
	return allowedOrigins.some((allowed) => allowed.toLowerCase() === wanted);
}
