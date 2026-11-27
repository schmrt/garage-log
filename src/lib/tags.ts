// Free-form tags on service records, expenses and files. Stored as one lower-case,
// space-separated string ("winter diy"), so they are easy to read in the database and to filter.

const MAX_TAGS = 10;
const MAX_LENGTH = 30;

/**
 * Cleans what the user typed ("Winter, DIY  #brakes") into "winter diy brakes": lower-case,
 * letters, numbers and dashes only, no duplicates, at most 10 tags of 30 characters.
 */
export function normalizeTags(input: string): string {
	const seen = new Set<string>();
	for (const raw of input.split(/[\s,;#]+/)) {
		const tag = raw
			.toLowerCase()
			.normalize('NFKD')
			.replace(/[^\p{Letter}\p{Number}-]/gu, '')
			.replace(/^-+|-+$/g, '')
			.slice(0, MAX_LENGTH);
		if (tag) seen.add(tag);
		if (seen.size >= MAX_TAGS) break;
	}
	return [...seen].join(' ');
}

export function tagList(stored: string): string[] {
	return stored ? stored.split(' ') : [];
}
