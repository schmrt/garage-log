// Picks the locale used to format numbers and dates, from the browser's Accept-Language
// header. Formatting on the server and in the browser with the same locale keeps them identical.

export function localeFromRequest(request: Request): string {
	const header = request.headers.get('accept-language') ?? '';
	const first = header.split(',')[0]?.split(';')[0]?.trim();
	if (first) {
		try {
			// Throws for anything that is not a valid language tag.
			return Intl.getCanonicalLocales(first)[0];
		} catch {
			// fall through
		}
	}
	return 'en-US';
}
