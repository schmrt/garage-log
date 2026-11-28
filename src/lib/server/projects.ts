// The Projects board: per-asset Kanban columns and cards for planned work (upgrades, repairs
// to get to, restorations), with checklists, parts, links and files. Finishing a card can log it.

import { and, asc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { normalizeTags } from '../tags.ts';
import { copyAttachment, listForCard, removeFilesFor } from './attachments.ts';
import type { Db } from './db/index.ts';
import {
	boardColumns,
	CARD_PRIORITIES,
	CARD_TYPES,
	cardChecklistItems,
	cardLinks,
	cardParts,
	PART_STATUSES,
	projectCards,
	scheduleItems
} from './db/schema.ts';
import { UserError } from './errors.ts';
import { field } from './forms.ts';
import { listMeters } from './meters.ts';
import { moveInList, placeInList } from './ordering.ts';
import { indexCard, removeFromIndex } from './search.ts';
import { createServiceRecord } from './service.ts';
import { getSetting, setSetting } from './settings.ts';

export type Column = typeof boardColumns.$inferSelect;
export type Card = typeof projectCards.$inferSelect;
export type Part = typeof cardParts.$inferSelect;

/** Done cards older than this fold away on the board (they stay searchable). */
export const COLLAPSE_DONE_DAYS = 30;

// ---------------------------------------------------------------- Columns

const DEFAULT_SET = { names: ['To-Do', 'In progress', 'Done'], done: 2 };
const defaultKey = (userId: string) => `board-columns:${userId}`;

/** The user's saved column set, or To-Do / In progress / Done. */
export function defaultColumnSet(db: Db, userId: string): { names: string[]; done: number } {
	const saved = getSetting(db, defaultKey(userId));
	if (saved) {
		try {
			const parsed = JSON.parse(saved) as { names: string[]; done: number };
			if (Array.isArray(parsed.names) && parsed.names.length > 0) return parsed;
		} catch {
			/* a damaged setting falls back to the built-in set */
		}
	}
	return DEFAULT_SET;
}

export function listColumns(db: Db, assetId: string): Column[] {
	return db
		.select()
		.from(boardColumns)
		.where(eq(boardColumns.assetId, assetId))
		.orderBy(asc(boardColumns.position), asc(boardColumns.createdAt))
		.all();
}

/** Creates the board's columns from the user's default set. Only for an asset with none. */
export function setupBoard(db: Db, assetId: string, userId: string): void {
	if (listColumns(db, assetId).length > 0) throw new UserError('This board is already set up.');
	const set = defaultColumnSet(db, userId);
	db.transaction((tx) =>
		set.names.forEach((name, position) =>
			tx
				.insert(boardColumns)
				.values({ assetId, name, position, isDone: position === set.done })
				.run()
		)
	);
}

function ownColumn(db: Db, assetId: string, columnId: string): Column {
	const column = db
		.select()
		.from(boardColumns)
		.where(and(eq(boardColumns.id, columnId), eq(boardColumns.assetId, assetId)))
		.get();
	if (!column) throw new UserError('That column no longer exists.');
	return column;
}

export function addColumn(db: Db, assetId: string, name: string): void {
	const columns = listColumns(db, assetId);
	if (columns.length === 0) throw new UserError('Set up the board first.');
	// New columns go before the done column, where work in progress belongs.
	const doneIndex = columns.findIndex((c) => c.isDone);
	const at = doneIndex >= 0 ? doneIndex : columns.length;
	db.transaction((tx) => {
		const row = tx.insert(boardColumns).values({ assetId, name, position: at }).returning().get();
		const order = placeInList(
			columns.map((c) => c.id),
			row.id,
			at
		);
		order.forEach((id, position) =>
			tx.update(boardColumns).set({ position }).where(eq(boardColumns.id, id)).run()
		);
	});
}

export function renameColumn(db: Db, assetId: string, columnId: string, name: string): void {
	ownColumn(db, assetId, columnId);
	db.update(boardColumns).set({ name }).where(eq(boardColumns.id, columnId)).run();
}

export function moveColumn(db: Db, assetId: string, columnId: string, direction: -1 | 1): void {
	ownColumn(db, assetId, columnId);
	const order = moveInList(
		listColumns(db, assetId).map((c) => c.id),
		columnId,
		direction
	);
	db.transaction((tx) =>
		order.forEach((id, position) =>
			tx.update(boardColumns).set({ position }).where(eq(boardColumns.id, id)).run()
		)
	);
}

/** Makes one column the "done" column. Cards already in it count as done from now. */
export function setDoneColumn(db: Db, assetId: string, columnId: string, now: string): void {
	ownColumn(db, assetId, columnId);
	db.transaction((tx) => {
		tx.update(boardColumns).set({ isDone: false }).where(eq(boardColumns.assetId, assetId)).run();
		tx.update(boardColumns).set({ isDone: true }).where(eq(boardColumns.id, columnId)).run();
		tx.update(projectCards)
			.set({ doneAt: null })
			.where(and(eq(projectCards.assetId, assetId)))
			.run();
		tx.update(projectCards).set({ doneAt: now }).where(eq(projectCards.columnId, columnId)).run();
	});
}

/** Deletes an empty column. The done column must stay, so pick another first. */
export function deleteColumn(db: Db, assetId: string, columnId: string): void {
	const column = ownColumn(db, assetId, columnId);
	if (column.isDone) throw new UserError('Make another column the done column first.');
	const cards = db.select().from(projectCards).where(eq(projectCards.columnId, columnId)).all();
	if (cards.length > 0)
		throw new UserError(`Move the ${cards.length} card(s) out of ${column.name} first.`);
	db.delete(boardColumns).where(eq(boardColumns.id, columnId)).run();
}

/** Saves this board's columns as the user's default for new boards. */
export function saveColumnsAsDefault(db: Db, userId: string, assetId: string): void {
	const columns = listColumns(db, assetId);
	if (columns.length === 0) throw new UserError('This board has no columns yet.');
	setSetting(
		db,
		defaultKey(userId),
		JSON.stringify({ names: columns.map((c) => c.name), done: columns.findIndex((c) => c.isDone) })
	);
}

// ---------------------------------------------------------------- Cards

export const cardSchema = z.object({
	title: field.requiredText('Title', 120),
	notes: field.text(10_000),
	type: z.enum(CARD_TYPES).default('other'),
	priority: z.enum(CARD_PRIORITIES).default('normal'),
	targetDate: field.optionalDate('Target date'),
	budgetCents: field.optionalMoneyCents('Budget'),
	scheduleItemId: z.preprocess((v) => (v === '' ? undefined : v), z.string().optional()),
	tags: field.text(400).transform(normalizeTags),
	remind: field.checkbox()
});
export type CardInput = z.infer<typeof cardSchema>;

function cardsIn(db: Db, columnId: string): Card[] {
	return db
		.select()
		.from(projectCards)
		.where(eq(projectCards.columnId, columnId))
		.orderBy(asc(projectCards.position), asc(projectCards.createdAt))
		.all();
}

export function getCard(db: Db, assetId: string, cardId: string): Card | undefined {
	return db
		.select()
		.from(projectCards)
		.where(and(eq(projectCards.id, cardId), eq(projectCards.assetId, assetId)))
		.get();
}

function ownCard(db: Db, assetId: string, cardId: string): Card {
	const card = getCard(db, assetId, cardId);
	if (!card) throw new UserError('That card no longer exists.');
	return card;
}

/** A schedule item may only be linked from a card on the same asset. */
function checkScheduleItem(db: Db, assetId: string, itemId: string | undefined): string | null {
	if (!itemId) return null;
	const item = db
		.select()
		.from(scheduleItems)
		.where(and(eq(scheduleItems.id, itemId), eq(scheduleItems.assetId, assetId)))
		.get();
	if (!item) throw new UserError('Pick a schedule item on this vehicle.', 'scheduleItemId');
	return item.id;
}

/** Adds a card at the bottom of a column (the first column if none is given). */
export function createCard(
	db: Db,
	assetId: string,
	currency: string,
	input: Partial<CardInput> & { title: string },
	columnId?: string,
	now = new Date().toISOString()
): Card {
	const columns = listColumns(db, assetId);
	if (columns.length === 0) throw new UserError('Set up the board first.');
	const column = columnId ? ownColumn(db, assetId, columnId) : columns[0];
	const card = db
		.insert(projectCards)
		.values({
			assetId,
			columnId: column.id,
			title: input.title,
			notes: input.notes ?? '',
			type: input.type ?? 'other',
			priority: input.priority ?? 'normal',
			targetDate: input.targetDate ?? null,
			budgetCents: input.budgetCents ?? null,
			currency,
			scheduleItemId: checkScheduleItem(db, assetId, input.scheduleItemId),
			tags: input.tags ?? '',
			remind: input.remind ?? false,
			position: cardsIn(db, column.id).length,
			doneAt: column.isDone ? now : null
		})
		.returning()
		.get();
	indexCard(db, card.id);
	return card;
}

export function updateCard(db: Db, assetId: string, cardId: string, input: CardInput): void {
	ownCard(db, assetId, cardId);
	db.update(projectCards)
		.set({
			...input,
			targetDate: input.targetDate ?? null,
			budgetCents: input.budgetCents ?? null,
			scheduleItemId: checkScheduleItem(db, assetId, input.scheduleItemId)
		})
		.where(eq(projectCards.id, cardId))
		.run();
	indexCard(db, cardId);
}

export function deleteCard(db: Db, dataDir: string, assetId: string, cardId: string): void {
	const card = ownCard(db, assetId, cardId);
	removeFilesFor(db, dataDir, { projectCardId: card.id });
	db.delete(projectCards).where(eq(projectCards.id, card.id)).run();
	removeFromIndex(db, 'card', card.id);
}

/**
 * Moves a card to a column, at a position (end if not given). Entering the done column stamps
 * `doneAt`; leaving it reopens the card. Returns whether the card has just become done.
 */
export function moveCard(
	db: Db,
	assetId: string,
	cardId: string,
	columnId: string,
	index?: number,
	now = new Date().toISOString()
): { becameDone: boolean } {
	const card = ownCard(db, assetId, cardId);
	const target = ownColumn(db, assetId, columnId);
	const wasDone = card.doneAt != null;
	const others = cardsIn(db, target.id).map((c) => c.id);
	const order = placeInList(others, card.id, index ?? others.length);
	db.transaction((tx) => {
		tx.update(projectCards)
			.set({
				columnId: target.id,
				doneAt: target.isDone ? (card.doneAt ?? now) : null
			})
			.where(eq(projectCards.id, card.id))
			.run();
		order.forEach((id, position) =>
			tx.update(projectCards).set({ position }).where(eq(projectCards.id, id)).run()
		);
	});
	return { becameDone: target.isDone && !wasDone };
}

/** Moves a card one place up or down within its column (the touch alternative to dragging). */
export function nudgeCard(db: Db, assetId: string, cardId: string, direction: -1 | 1): void {
	const card = ownCard(db, assetId, cardId);
	const order = moveInList(
		cardsIn(db, card.columnId).map((c) => c.id),
		card.id,
		direction
	);
	db.transaction((tx) =>
		order.forEach((id, position) =>
			tx.update(projectCards).set({ position }).where(eq(projectCards.id, id)).run()
		)
	);
}

// ---------------------------------------------------------------- Checklist, parts, links

export function addChecklistItem(db: Db, assetId: string, cardId: string, text: string): void {
	ownCard(db, assetId, cardId);
	const position = db
		.select()
		.from(cardChecklistItems)
		.where(eq(cardChecklistItems.cardId, cardId))
		.all().length;
	db.insert(cardChecklistItems).values({ cardId, text, position }).run();
}

function checklistItemOnCard(db: Db, assetId: string, cardId: string, itemId: string) {
	ownCard(db, assetId, cardId);
	const item = db
		.select()
		.from(cardChecklistItems)
		.where(and(eq(cardChecklistItems.id, itemId), eq(cardChecklistItems.cardId, cardId)))
		.get();
	if (!item) throw new UserError('That checklist item no longer exists.');
	return item;
}

export function setChecklistDone(
	db: Db,
	assetId: string,
	cardId: string,
	itemId: string,
	done: boolean
): void {
	checklistItemOnCard(db, assetId, cardId, itemId);
	db.update(cardChecklistItems).set({ done }).where(eq(cardChecklistItems.id, itemId)).run();
}

export function deleteChecklistItem(db: Db, assetId: string, cardId: string, itemId: string): void {
	checklistItemOnCard(db, assetId, cardId, itemId);
	db.delete(cardChecklistItems).where(eq(cardChecklistItems.id, itemId)).run();
}

const httpUrl = z
	.string()
	.trim()
	.max(2000)
	.refine((v) => {
		try {
			const u = new URL(v);
			return u.protocol === 'http:' || u.protocol === 'https:';
		} catch {
			return false;
		}
	}, 'Enter a web address starting with http:// or https://.');

export const partSchema = z.object({
	name: field.requiredText('Part', 120),
	partNumber: field.text(80),
	vendor: field.text(100),
	link: z.preprocess((v) => (v === '' ? undefined : v), httpUrl.optional()),
	quantity: z.preprocess(
		(v) => (v === '' || v == null ? 1 : v),
		z.coerce
			.number({ error: 'Quantity must be a number.' })
			.positive('Quantity must be more than 0.')
			.max(10_000)
	),
	costCents: field.optionalMoneyCents('Cost each'),
	status: z.enum(PART_STATUSES).default('to_buy')
});

export function addPart(
	db: Db,
	assetId: string,
	cardId: string,
	input: z.infer<typeof partSchema>
): void {
	ownCard(db, assetId, cardId);
	const position = db.select().from(cardParts).where(eq(cardParts.cardId, cardId)).all().length;
	db.insert(cardParts)
		.values({
			cardId,
			...input,
			link: input.link ?? '',
			costCents: input.costCents ?? null,
			position
		})
		.run();
	indexCard(db, cardId);
}

function partOnCard(db: Db, assetId: string, cardId: string, partId: string) {
	ownCard(db, assetId, cardId);
	const part = db
		.select()
		.from(cardParts)
		.where(and(eq(cardParts.id, partId), eq(cardParts.cardId, cardId)))
		.get();
	if (!part) throw new UserError('That part no longer exists.');
	return part;
}

export function setPartStatus(
	db: Db,
	assetId: string,
	cardId: string,
	partId: string,
	status: Part['status']
): void {
	partOnCard(db, assetId, cardId, partId);
	db.update(cardParts).set({ status }).where(eq(cardParts.id, partId)).run();
}

export function deletePart(db: Db, assetId: string, cardId: string, partId: string): void {
	partOnCard(db, assetId, cardId, partId);
	db.delete(cardParts).where(eq(cardParts.id, partId)).run();
	indexCard(db, cardId);
}

export const linkSchema = z.object({ url: httpUrl, label: field.text(120) });

export function addLink(
	db: Db,
	assetId: string,
	cardId: string,
	input: z.infer<typeof linkSchema>
): void {
	ownCard(db, assetId, cardId);
	const position = db.select().from(cardLinks).where(eq(cardLinks.cardId, cardId)).all().length;
	db.insert(cardLinks)
		.values({ cardId, ...input, position })
		.run();
}

export function deleteLink(db: Db, assetId: string, cardId: string, linkId: string): void {
	ownCard(db, assetId, cardId);
	db.delete(cardLinks)
		.where(and(eq(cardLinks.id, linkId), eq(cardLinks.cardId, cardId)))
		.run();
}

// ---------------------------------------------------------------- Reading the board

/** Total of the parts list (quantity × cost each), in cents; parts without a cost count as 0. */
export function partsTotal(parts: { quantity: number; costCents: number | null }[]): number {
	return parts.reduce((sum, p) => sum + Math.round(p.quantity * (p.costCents ?? 0)), 0);
}

export type CardSummary = Card & {
	checklistDone: number;
	checklistTotal: number;
	partsCents: number;
	/** A done card older than COLLAPSE_DONE_DAYS, folded away on the board. */
	collapsed: boolean;
};

function summaries(db: Db, cards: Card[], today: string): CardSummary[] {
	if (cards.length === 0) return [];
	const ids = cards.map((c) => c.id);
	const checklist = db
		.select()
		.from(cardChecklistItems)
		.where(inArray(cardChecklistItems.cardId, ids))
		.all();
	const parts = db.select().from(cardParts).where(inArray(cardParts.cardId, ids)).all();
	const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - COLLAPSE_DONE_DAYS * 86_400_000)
		.toISOString()
		.slice(0, 10);
	return cards.map((c) => {
		const items = checklist.filter((i) => i.cardId === c.id);
		return {
			...c,
			checklistDone: items.filter((i) => i.done).length,
			checklistTotal: items.length,
			partsCents: partsTotal(parts.filter((p) => p.cardId === c.id)),
			collapsed: c.doneAt != null && c.doneAt.slice(0, 10) < cutoff
		};
	});
}

/** The board: every column in order with its cards in order. */
export function board(db: Db, assetId: string, today: string) {
	return listColumns(db, assetId).map((column) => ({
		...column,
		cards: summaries(db, cardsIn(db, column.id), today)
	}));
}

/** One card with everything on it. */
export function cardDetails(db: Db, assetId: string, cardId: string) {
	const card = getCard(db, assetId, cardId);
	if (!card) return undefined;
	const parts = db
		.select()
		.from(cardParts)
		.where(eq(cardParts.cardId, cardId))
		.orderBy(asc(cardParts.position))
		.all();
	return {
		card,
		column: listColumns(db, assetId).find((c) => c.id === card.columnId)!,
		checklist: db
			.select()
			.from(cardChecklistItems)
			.where(eq(cardChecklistItems.cardId, cardId))
			.orderBy(asc(cardChecklistItems.position))
			.all(),
		parts,
		partsCents: partsTotal(parts),
		links: db
			.select()
			.from(cardLinks)
			.where(eq(cardLinks.cardId, cardId))
			.orderBy(asc(cardLinks.position))
			.all(),
		files: listForCard(db, cardId)
	};
}

/** Cards from every given asset, for the garage-wide projects view. */
export function cardsForAssets(db: Db, assetIds: string[], today: string) {
	if (assetIds.length === 0) return [];
	const cards = db
		.select({ card: projectCards, columnName: boardColumns.name, isDone: boardColumns.isDone })
		.from(projectCards)
		.innerJoin(boardColumns, eq(boardColumns.id, projectCards.columnId))
		.where(inArray(projectCards.assetId, assetIds))
		.orderBy(asc(boardColumns.position), asc(projectCards.position))
		.all();
	const summary = new Map(
		summaries(
			db,
			cards.map((c) => c.card),
			today
		).map((s) => [s.id, s])
	);
	return cards.map((c) => ({
		...summary.get(c.card.id)!,
		columnName: c.columnName,
		isDone: c.isDone
	}));
}

// ---------------------------------------------------------------- Finishing a card

/** What the "create a service record" form starts with, taken from the card. */
export function finishDefaults(db: Db, assetId: string, cardId: string, today: string) {
	const details = cardDetails(db, assetId, cardId);
	if (!details) throw new UserError('That card no longer exists.');
	const meter = listMeters(db, assetId)[0];
	return {
		date: today,
		meterId: meter?.id ?? null,
		meterValue: meter?.currentValue ?? null,
		description: details.card.title,
		parts: details.parts
			.map((p) =>
				[p.quantity !== 1 ? `${p.quantity} ×` : '', p.name, p.partNumber && `(${p.partNumber})`]
					.filter(Boolean)
					.join(' ')
			)
			.join(', '),
		costCents: details.partsCents > 0 ? details.partsCents : null
	};
}

export const finishSchema = z.object({
	date: field.date('Date'),
	meterValue: field.optionalNumber('Mileage'),
	description: field.requiredText('Description', 200),
	parts: field.text(500),
	cost: field.optionalMoneyCents('Total cost')
});

/**
 * Logs a finished card as a service record (with its expense when a cost is given) and copies
 * the card's files onto it. Optional, and once only: the card remembers the record.
 */
export function finishCard(
	db: Db,
	dataDir: string,
	assetId: string,
	cardId: string,
	currency: string,
	input: z.infer<typeof finishSchema>
): string {
	const details = cardDetails(db, assetId, cardId);
	if (!details) throw new UserError('That card no longer exists.');
	if (details.card.serviceRecordId) throw new UserError('This card already has a service record.');
	const meter = listMeters(db, assetId)[0];
	return db.transaction((tx) => {
		const { record } = createServiceRecord(
			tx,
			assetId,
			{
				date: input.date,
				performedBy: 'self',
				shopName: '',
				notes: details.card.notes.slice(0, 5000),
				tags: details.card.tags,
				costCents: input.cost ?? null,
				readings:
					input.meterValue != null && meter ? [{ meterId: meter.id, value: input.meterValue }] : [],
				lines: [
					{
						scheduleItemId: details.card.scheduleItemId,
						description: input.description,
						// "Other" work is logged as routine service; the rest keep their kind.
						type: details.card.type === 'other' ? 'service' : details.card.type,
						parts: input.parts
					}
				]
			},
			currency
		);
		for (const file of details.files)
			copyAttachment(tx, dataDir, file, { assetId, serviceRecordId: record.id });
		tx.update(projectCards)
			.set({ serviceRecordId: record.id })
			.where(eq(projectCards.id, cardId))
			.run();
		return record.id;
	});
}
