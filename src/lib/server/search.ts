// Full-text search across everything a user can see, using SQLite's built-in FTS5.
// Each save calls one of the index* functions; startup rebuilds the whole index from scratch.

import { inArray, sql } from 'drizzle-orm';
import type { Db } from './db/index.ts';
import {
	assets,
	assetShares,
	attachments,
	cardParts,
	expenses,
	projectCards,
	scheduleItems,
	serviceLineItems,
	serviceRecords
} from './db/schema.ts';
import { eq } from 'drizzle-orm';

export type SearchKind = 'asset' | 'service' | 'expense' | 'file' | 'schedule' | 'card';

function put(
	db: Db,
	kind: SearchKind,
	recordId: string,
	assetId: string,
	title: string,
	body: string,
	tags: string
) {
	db.run(sql`DELETE FROM search_index WHERE kind = ${kind} AND record_id = ${recordId}`);
	db.run(
		sql`INSERT INTO search_index (kind, record_id, asset_id, title, body, tags)
		    VALUES (${kind}, ${recordId}, ${assetId}, ${title}, ${body}, ${tags})`
	);
}

export function removeFromIndex(db: Db, kind: SearchKind, recordId: string): void {
	db.run(sql`DELETE FROM search_index WHERE kind = ${kind} AND record_id = ${recordId}`);
}

/** Removes everything indexed for an asset (used when the asset is deleted). */
export function removeAssetFromIndex(db: Db, assetId: string): void {
	db.run(sql`DELETE FROM search_index WHERE asset_id = ${assetId}`);
}

export function indexAsset(db: Db, assetId: string): void {
	const a = db.select().from(assets).where(eq(assets.id, assetId)).get();
	if (!a) return removeFromIndex(db, 'asset', assetId);
	put(
		db,
		'asset',
		a.id,
		a.id,
		a.name,
		[a.year, a.make, a.model, a.plate, a.vin, a.notes].filter(Boolean).join(' '),
		''
	);
}

export function indexServiceRecord(db: Db, recordId: string): void {
	const r = db.select().from(serviceRecords).where(eq(serviceRecords.id, recordId)).get();
	if (!r) return removeFromIndex(db, 'service', recordId);
	const lines = db
		.select()
		.from(serviceLineItems)
		.where(eq(serviceLineItems.serviceRecordId, r.id))
		.all();
	put(
		db,
		'service',
		r.id,
		r.assetId,
		lines.map((l) => l.description).join(', '),
		[r.notes, r.shopName, ...lines.map((l) => l.parts)].filter(Boolean).join(' '),
		r.tags
	);
}

export function indexExpense(db: Db, expenseId: string): void {
	const e = db.select().from(expenses).where(eq(expenses.id, expenseId)).get();
	if (!e) return removeFromIndex(db, 'expense', expenseId);
	put(
		db,
		'expense',
		e.id,
		e.assetId,
		[e.category, e.vendor].filter(Boolean).join(' · '),
		e.note,
		e.tags
	);
}

export function indexAttachment(db: Db, attachmentId: string): void {
	const f = db.select().from(attachments).where(eq(attachments.id, attachmentId)).get();
	if (!f) return removeFromIndex(db, 'file', attachmentId);
	put(db, 'file', f.id, f.assetId, f.fileName, '', f.tags);
}

export function indexScheduleItem(db: Db, itemId: string): void {
	const i = db.select().from(scheduleItems).where(eq(scheduleItems.id, itemId)).get();
	if (!i) return removeFromIndex(db, 'schedule', itemId);
	put(
		db,
		'schedule',
		i.id,
		i.assetId,
		i.name,
		[i.partsSpec, i.notes].filter(Boolean).join(' '),
		''
	);
}

/** A project card: title, notes, and its parts' names, numbers and vendors. Done cards too. */
export function indexCard(db: Db, cardId: string): void {
	const c = db.select().from(projectCards).where(eq(projectCards.id, cardId)).get();
	if (!c) return removeFromIndex(db, 'card', cardId);
	const parts = db.select().from(cardParts).where(eq(cardParts.cardId, cardId)).all();
	put(
		db,
		'card',
		c.id,
		c.assetId,
		c.title,
		[c.notes, ...parts.map((p) => [p.name, p.partNumber, p.vendor].filter(Boolean).join(' '))]
			.filter(Boolean)
			.join(' '),
		c.tags
	);
}

/** Empties and refills the index from the tables. Fast at this app's size (under 100 assets). */
export function rebuildSearchIndex(db: Db): void {
	db.transaction((tx) => {
		tx.run(sql`DELETE FROM search_index`);
		for (const { id } of tx.select({ id: assets.id }).from(assets).all()) indexAsset(tx, id);
		for (const { id } of tx.select({ id: serviceRecords.id }).from(serviceRecords).all())
			indexServiceRecord(tx, id);
		for (const { id } of tx.select({ id: expenses.id }).from(expenses).all()) indexExpense(tx, id);
		for (const { id } of tx.select({ id: attachments.id }).from(attachments).all())
			indexAttachment(tx, id);
		for (const { id } of tx.select({ id: scheduleItems.id }).from(scheduleItems).all())
			indexScheduleItem(tx, id);
		for (const { id } of tx.select({ id: projectCards.id }).from(projectCards).all())
			indexCard(tx, id);
	});
}

/**
 * Turns what the user typed into a safe FTS5 query: every word must match, and each word
 * also matches longer words starting with it ("filt" finds "filter"). Quotes are removed so
 * nothing typed can change the query's meaning.
 */
export function toFtsQuery(input: string): string | null {
	const words = input
		.normalize('NFKC')
		.split(/\s+/)
		.map((w) => w.replace(/["*^:(){}[\]]/g, '').trim())
		.filter((w) => w.length > 0)
		.slice(0, 8);
	if (words.length === 0) return null;
	return words.map((w) => `"${w}"*`).join(' ');
}

export type SearchHit = {
	kind: SearchKind;
	recordId: string;
	assetId: string;
	title: string;
	/** Matching text with the matched words wrapped in \u0001 … \u0002 markers. */
	snippet: string;
	tags: string;
};

/** Assets the user owns or has been shared. Search never looks anywhere else. */
function visibleAssetIds(db: Db, userId: string): string[] {
	const owned = db.select({ id: assets.id }).from(assets).where(eq(assets.ownerId, userId)).all();
	const shared = db
		.select({ id: assetShares.assetId })
		.from(assetShares)
		.where(eq(assetShares.userId, userId))
		.all();
	return [...owned, ...shared].map((r) => r.id);
}

export function search(db: Db, userId: string, input: string, limit = 50): SearchHit[] {
	const query = toFtsQuery(input);
	const ids = visibleAssetIds(db, userId);
	if (!query || ids.length === 0) return [];
	// The asset filter is applied in SQL, so other people's records are never even read.
	const idList = sql.join(
		ids.map((id) => sql`${id}`),
		sql`, `
	);
	return db.all<SearchHit>(sql`
		SELECT kind, record_id AS recordId, asset_id AS assetId, title, tags,
		       snippet(search_index, -1, char(1), char(2), '…', 10) AS snippet
		FROM search_index
		WHERE search_index MATCH ${query} AND asset_id IN (${idList})
		ORDER BY rank
		LIMIT ${limit}
	`);
}

/** Every tag used on records the user can see, for autocomplete. */
export function knownTags(db: Db, userId: string): string[] {
	const ids = visibleAssetIds(db, userId);
	if (ids.length === 0) return [];
	const rows = [
		...db
			.select({ tags: serviceRecords.tags })
			.from(serviceRecords)
			.where(inArray(serviceRecords.assetId, ids))
			.all(),
		...db
			.select({ tags: expenses.tags })
			.from(expenses)
			.where(inArray(expenses.assetId, ids))
			.all(),
		...db
			.select({ tags: attachments.tags })
			.from(attachments)
			.where(inArray(attachments.assetId, ids))
			.all(),
		...db
			.select({ tags: projectCards.tags })
			.from(projectCards)
			.where(inArray(projectCards.assetId, ids))
			.all()
	];
	const all = new Set<string>();
	for (const r of rows) for (const t of r.tags.split(' ')) if (t) all.add(t);
	return [...all].sort();
}
