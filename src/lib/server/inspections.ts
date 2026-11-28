// Inspection checklists: run a template (built-in or the user's own) on an asset, answering
// each item pass, fail or not applicable, and save it as a dated record. Failed items can
// become project cards.

import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { AssetType } from '../asset-types.ts';
import { inspectionStartersFor } from '../templates/inspections.ts';
import { listForInspectionResults, removeFilesFor } from './attachments.ts';
import type { Db } from './db/index.ts';
import {
	INSPECTION_RESULTS,
	inspectionResults,
	inspections,
	inspectionTemplates
} from './db/schema.ts';
import { UserError } from './errors.ts';
import { field } from './forms.ts';
import { createCard, listColumns, setupBoard } from './projects.ts';

export type Inspection = typeof inspections.$inferSelect;
export type InspectionResult = typeof inspectionResults.$inferSelect;

/** A template to run: built-in ones have an id like "builtin:0". */
export type RunnableTemplate = { id: string; name: string; items: string[]; builtIn: boolean };

// ---------------------------------------------------------------- Templates

const itemsJson = z.array(z.string());

export function listInspectionTemplates(db: Db, userId: string) {
	return db
		.select()
		.from(inspectionTemplates)
		.where(eq(inspectionTemplates.userId, userId))
		.orderBy(asc(inspectionTemplates.name))
		.all()
		.map((t) => {
			const parsed = itemsJson.safeParse(JSON.parse(t.items));
			return {
				id: t.id,
				name: t.name,
				assetType: t.assetType,
				items: parsed.success ? parsed.data : []
			};
		});
}

/** Built-in templates for the asset's type, then the user's own. */
export function templatesFor(db: Db, userId: string, type: AssetType): RunnableTemplate[] {
	return [
		...inspectionStartersFor(type).map((t, i) => ({
			id: `builtin:${i}`,
			name: t.name,
			items: t.items,
			builtIn: true
		})),
		...listInspectionTemplates(db, userId)
			.filter((t) => !t.assetType || t.assetType === type)
			.map((t) => ({ id: t.id, name: t.name, items: t.items, builtIn: false }))
	];
}

export const templateSchema = z.object({
	name: field.requiredText('Name', 60),
	assetType: z.preprocess((v) => (v === '' ? undefined : v), z.string().optional()),
	/** One item per line. */
	items: field.requiredText('Items', 5000).transform((text) =>
		text
			.split('\n')
			.map((l) => l.trim())
			.filter(Boolean)
			.slice(0, 100)
	)
});

export function saveInspectionTemplate(
	db: Db,
	userId: string,
	input: { name: string; assetType: AssetType | null; items: string[] }
): void {
	if (input.items.length === 0)
		throw new UserError('Add at least one item, one per line.', 'items');
	db.insert(inspectionTemplates)
		.values({
			userId,
			name: input.name,
			assetType: input.assetType,
			items: JSON.stringify(input.items)
		})
		.run();
}

export function deleteInspectionTemplate(db: Db, userId: string, id: string): void {
	db.delete(inspectionTemplates)
		.where(and(eq(inspectionTemplates.id, id), eq(inspectionTemplates.userId, userId)))
		.run();
}

// ---------------------------------------------------------------- Running one

export const runSchema = z.object({
	name: field.requiredText('Name', 60),
	date: field.date('Date'),
	meterValue: field.optionalNumber('Mileage'),
	notes: field.text(2000)
});

/** Reads the per-item answers (result_0, note_0, label_0, …) from a submitted checklist. */
export function readAnswers(
	formData: FormData
): { label: string; result: InspectionResult['result']; note: string }[] {
	const answers = [];
	for (let i = 0; i < 100; i++) {
		const label = formData.get(`label_${i}`);
		if (typeof label !== 'string') break;
		const result = formData.get(`result_${i}`);
		if (typeof result !== 'string' || !(INSPECTION_RESULTS as readonly string[]).includes(result))
			throw new UserError(`Answer "${label}": pass, fail or not applicable.`);
		const note = formData.get(`note_${i}`);
		answers.push({
			label: label.slice(0, 200),
			result: result as InspectionResult['result'],
			note: typeof note === 'string' ? note.trim().slice(0, 500) : ''
		});
	}
	if (answers.length === 0) throw new UserError('The checklist has no items.');
	return answers;
}

/** Saves a completed inspection with its answers. Returns the new inspection and result IDs. */
export function saveInspection(
	db: Db,
	assetId: string,
	run: z.infer<typeof runSchema>,
	answers: ReturnType<typeof readAnswers>
): { inspection: Inspection; resultIds: string[] } {
	return db.transaction((tx) => {
		const inspection = tx
			.insert(inspections)
			.values({
				assetId,
				name: run.name,
				date: run.date,
				meterValue: run.meterValue ?? null,
				notes: run.notes
			})
			.returning()
			.get();
		const resultIds = answers.map(
			(a, position) =>
				tx
					.insert(inspectionResults)
					.values({ inspectionId: inspection.id, ...a, position })
					.returning({ id: inspectionResults.id })
					.get().id
		);
		return { inspection, resultIds };
	});
}

export function listInspections(db: Db, assetId: string) {
	const rows = db
		.select()
		.from(inspections)
		.where(eq(inspections.assetId, assetId))
		.orderBy(desc(inspections.date), desc(inspections.createdAt))
		.all();
	if (rows.length === 0) return [];
	const results = db
		.select({ inspectionId: inspectionResults.inspectionId, result: inspectionResults.result })
		.from(inspectionResults)
		.where(
			inArray(
				inspectionResults.inspectionId,
				rows.map((r) => r.id)
			)
		)
		.all();
	return rows.map((r) => {
		const mine = results.filter((x) => x.inspectionId === r.id);
		return { ...r, total: mine.length, failed: mine.filter((x) => x.result === 'fail').length };
	});
}

export function inspectionDetails(db: Db, assetId: string, inspectionId: string) {
	const inspection = db
		.select()
		.from(inspections)
		.where(and(eq(inspections.id, inspectionId), eq(inspections.assetId, assetId)))
		.get();
	if (!inspection) return undefined;
	const results = db
		.select()
		.from(inspectionResults)
		.where(eq(inspectionResults.inspectionId, inspection.id))
		.orderBy(asc(inspectionResults.position))
		.all();
	return {
		inspection,
		results,
		photos: listForInspectionResults(
			db,
			results.map((r) => r.id)
		)
	};
}

export function deleteInspection(
	db: Db,
	dataDir: string,
	assetId: string,
	inspectionId: string
): void {
	const details = inspectionDetails(db, assetId, inspectionId);
	if (!details) return;
	removeFilesFor(db, dataDir, { inspectionResultIds: details.results.map((r) => r.id) });
	db.delete(inspections).where(eq(inspections.id, inspectionId)).run();
}

/**
 * Turns a failed item into a project card ("Fix: Wipers"), setting up the board first if
 * needed. Once only per item.
 */
export function cardForFailedItem(
	db: Db,
	assetId: string,
	userId: string,
	currency: string,
	inspectionId: string,
	resultId: string
): string {
	const details = inspectionDetails(db, assetId, inspectionId);
	const result = details?.results.find((r) => r.id === resultId);
	if (!details || !result) throw new UserError('That item no longer exists.');
	if (result.result !== 'fail') throw new UserError('Only failed items become cards.');
	if (result.projectCardId) throw new UserError('This item already has a card.');
	return db.transaction((tx) => {
		if (listColumns(tx, assetId).length === 0) setupBoard(tx, assetId, userId);
		const card = createCard(tx, assetId, currency, {
			title: `Fix: ${result.label}`.slice(0, 120),
			notes: [
				`Failed on the ${details.inspection.name} of ${details.inspection.date}.`,
				result.note
			]
				.filter(Boolean)
				.join('\n\n'),
			type: 'repair'
		});
		tx.update(inspectionResults)
			.set({ projectCardId: card.id })
			.where(eq(inspectionResults.id, resultId))
			.run();
		return card.id;
	});
}
