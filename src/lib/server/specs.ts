// The Specs tab: a reference sheet of facts for working on an asset (capacities, torque values,
// part numbers), in groups the user arranges. Every value is typed in by the user.

import { and, asc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { AssetType } from '../asset-types.ts';
import { specStarterFor } from '../templates/specs.ts';
import type { Db } from './db/index.ts';
import { scheduleItems, scheduleItemSpecs, specEntries, specGroups } from './db/schema.ts';
import { UserError } from './errors.ts';
import { field } from './forms.ts';
import { moveInList } from './ordering.ts';

export type SpecEntry = typeof specEntries.$inferSelect;
export type SpecGroup = typeof specGroups.$inferSelect & { entries: SpecEntry[] };

export const entrySchema = z.object({
	label: field.requiredText('Label', 80),
	value: field.text(200),
	note: field.text(500)
});

/** Every group on the asset, in order, each with its entries in order. */
export function listSpecs(db: Db, assetId: string): SpecGroup[] {
	const groups = db
		.select()
		.from(specGroups)
		.where(eq(specGroups.assetId, assetId))
		.orderBy(asc(specGroups.position), asc(specGroups.createdAt))
		.all();
	if (groups.length === 0) return [];
	const entries = db
		.select()
		.from(specEntries)
		.where(
			inArray(
				specEntries.groupId,
				groups.map((g) => g.id)
			)
		)
		.orderBy(asc(specEntries.position), asc(specEntries.createdAt))
		.all();
	return groups.map((g) => ({ ...g, entries: entries.filter((e) => e.groupId === g.id) }));
}

/** Pinned entries, for the Overview tab. */
export function pinnedSpecs(db: Db, assetId: string): (SpecEntry & { groupName: string })[] {
	return listSpecs(db, assetId).flatMap((g) =>
		g.entries.filter((e) => e.pinned).map((e) => ({ ...e, groupName: g.name }))
	);
}

/**
 * Adds the starter groups and labels for the asset's type, with blank values. Groups already on
 * the sheet (by name) are skipped, so pressing it twice adds nothing.
 */
export function addStarterSpecs(db: Db, assetId: string, type: AssetType): number {
	const existing = listSpecs(db, assetId);
	const have = new Set(existing.map((g) => g.name.toLowerCase()));
	const missing = specStarterFor(type).filter((s) => !have.has(s.group.toLowerCase()));
	if (missing.length === 0) throw new UserError('The starter groups are already on this sheet.');
	let count = 0;
	db.transaction((tx) => {
		missing.forEach((starter, gi) => {
			const group = tx
				.insert(specGroups)
				.values({ assetId, name: starter.group, position: existing.length + gi })
				.returning()
				.get();
			starter.labels.forEach((label, ei) => {
				tx.insert(specEntries).values({ groupId: group.id, label, position: ei }).run();
				count++;
			});
		});
	});
	return count;
}

function ownGroup(db: Db, assetId: string, groupId: string) {
	const group = db
		.select()
		.from(specGroups)
		.where(and(eq(specGroups.id, groupId), eq(specGroups.assetId, assetId)))
		.get();
	if (!group) throw new UserError('That group no longer exists.');
	return group;
}

/** An entry, but only if it is on this asset (the access check is on the asset). */
function ownEntry(db: Db, assetId: string, entryId: string) {
	const row = db
		.select({ entry: specEntries })
		.from(specEntries)
		.innerJoin(specGroups, eq(specGroups.id, specEntries.groupId))
		.where(and(eq(specEntries.id, entryId), eq(specGroups.assetId, assetId)))
		.get();
	if (!row) throw new UserError('That entry no longer exists.');
	return row.entry;
}

export function addGroup(db: Db, assetId: string, name: string): void {
	const position = db.select().from(specGroups).where(eq(specGroups.assetId, assetId)).all().length;
	db.insert(specGroups).values({ assetId, name, position }).run();
}

export function renameGroup(db: Db, assetId: string, groupId: string, name: string): void {
	ownGroup(db, assetId, groupId);
	db.update(specGroups).set({ name }).where(eq(specGroups.id, groupId)).run();
}

export function deleteGroup(db: Db, assetId: string, groupId: string): void {
	ownGroup(db, assetId, groupId);
	db.delete(specGroups).where(eq(specGroups.id, groupId)).run();
}

export function moveGroup(db: Db, assetId: string, groupId: string, direction: -1 | 1): void {
	const ids = listSpecs(db, assetId).map((g) => g.id);
	const order = moveInList(ids, groupId, direction);
	db.transaction((tx) =>
		order.forEach((id, position) =>
			tx.update(specGroups).set({ position }).where(eq(specGroups.id, id)).run()
		)
	);
}

export function addEntry(
	db: Db,
	assetId: string,
	groupId: string,
	input: z.infer<typeof entrySchema>
): void {
	ownGroup(db, assetId, groupId);
	const position = db
		.select()
		.from(specEntries)
		.where(eq(specEntries.groupId, groupId))
		.all().length;
	db.insert(specEntries)
		.values({ groupId, ...input, position })
		.run();
}

export function updateEntry(
	db: Db,
	assetId: string,
	entryId: string,
	input: z.infer<typeof entrySchema>
): void {
	ownEntry(db, assetId, entryId);
	db.update(specEntries).set(input).where(eq(specEntries.id, entryId)).run();
}

export function setPinned(db: Db, assetId: string, entryId: string, pinned: boolean): void {
	ownEntry(db, assetId, entryId);
	db.update(specEntries).set({ pinned }).where(eq(specEntries.id, entryId)).run();
}

export function deleteEntry(db: Db, assetId: string, entryId: string): void {
	ownEntry(db, assetId, entryId);
	db.delete(specEntries).where(eq(specEntries.id, entryId)).run();
}

export function moveEntry(db: Db, assetId: string, entryId: string, direction: -1 | 1): void {
	const entry = ownEntry(db, assetId, entryId);
	const ids = db
		.select({ id: specEntries.id })
		.from(specEntries)
		.where(eq(specEntries.groupId, entry.groupId))
		.orderBy(asc(specEntries.position), asc(specEntries.createdAt))
		.all()
		.map((r) => r.id);
	const order = moveInList(ids, entryId, direction);
	db.transaction((tx) =>
		order.forEach((id, position) =>
			tx.update(specEntries).set({ position }).where(eq(specEntries.id, id)).run()
		)
	);
}

// ---------------------------------------------------------------- Links to schedule items

/** Replaces which spec entries a schedule item shows. Entries from other assets are ignored. */
export function setItemSpecs(db: Db, assetId: string, itemId: string, entryIds: string[]): void {
	const item = db
		.select()
		.from(scheduleItems)
		.where(and(eq(scheduleItems.id, itemId), eq(scheduleItems.assetId, assetId)))
		.get();
	if (!item) throw new UserError('That schedule item no longer exists.');
	const allowed = new Set(listSpecs(db, assetId).flatMap((g) => g.entries.map((e) => e.id)));
	db.transaction((tx) => {
		tx.delete(scheduleItemSpecs).where(eq(scheduleItemSpecs.scheduleItemId, itemId)).run();
		for (const id of new Set(entryIds))
			if (allowed.has(id))
				tx.insert(scheduleItemSpecs).values({ scheduleItemId: itemId, specEntryId: id }).run();
	});
}

/** Spec entries linked to each of the given schedule items, for showing where work is logged. */
export function specsForItems(
	db: Db,
	itemIds: string[]
): Map<string, { id: string; label: string; value: string; note: string }[]> {
	const result = new Map<string, { id: string; label: string; value: string; note: string }[]>();
	if (itemIds.length === 0) return result;
	const rows = db
		.select({ itemId: scheduleItemSpecs.scheduleItemId, entry: specEntries })
		.from(scheduleItemSpecs)
		.innerJoin(specEntries, eq(specEntries.id, scheduleItemSpecs.specEntryId))
		.where(inArray(scheduleItemSpecs.scheduleItemId, itemIds))
		.orderBy(asc(specEntries.label))
		.all();
	for (const r of rows) {
		const list = result.get(r.itemId) ?? [];
		list.push({ id: r.entry.id, label: r.entry.label, value: r.entry.value, note: r.entry.note });
		result.set(r.itemId, list);
	}
	return result;
}
