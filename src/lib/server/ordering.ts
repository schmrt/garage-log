// Small helpers for lists the user arranges by hand (spec groups and entries, board columns,
// cards): moving one item up or down, and writing the new positions back.

/** The ids in their new order after moving `id` one place up (-1) or down (+1). Pure. */
export function moveInList(ids: string[], id: string, direction: -1 | 1): string[] {
	const from = ids.indexOf(id);
	const to = from + direction;
	if (from < 0 || to < 0 || to >= ids.length) return ids;
	const result = [...ids];
	[result[from], result[to]] = [result[to], result[from]];
	return result;
}

/** The ids with `id` placed at `index` (clamped), for drag and drop. Pure. */
export function placeInList(ids: string[], id: string, index: number): string[] {
	const rest = ids.filter((x) => x !== id);
	const at = Math.max(0, Math.min(index, rest.length));
	return [...rest.slice(0, at), id, ...rest.slice(at)];
}
