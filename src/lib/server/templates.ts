// Starter schedules a user saved from one of their own assets ("Save as my template").
// Stored as JSON in the same shape as the built-in templates, so the starter page treats both alike.

import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { AssetType } from '../asset-types.ts';
import { SCHEDULE_CATEGORIES } from '../schedule-types.ts';
import type { TemplateItem } from '../templates/maintenance.ts';
import type { Db } from './db/index.ts';
import { meters, scheduleItems, scheduleTemplates } from './db/schema.ts';
import { UserError } from './errors.ts';

export type SavedTemplate = {
	id: string;
	name: string;
	assetType: AssetType;
	items: TemplateItem[];
};

/** Checks stored JSON on the way out too, so a hand-edited database cannot break the page. */
const itemsSchema = z.array(
	z.object({
		name: z.string(),
		category: z.enum(SCHEDULE_CATEGORIES),
		miles: z.number().positive().optional(),
		km: z.number().positive().optional(),
		hours: z.number().positive().optional(),
		months: z.number().int().positive().optional(),
		partsSpec: z.string().optional(),
		notes: z.string().optional()
	})
);

function parseItems(json: string): TemplateItem[] {
	const result = itemsSchema.safeParse(JSON.parse(json));
	return result.success ? result.data : [];
}

export function listTemplates(db: Db, userId: string): SavedTemplate[] {
	return db
		.select()
		.from(scheduleTemplates)
		.where(eq(scheduleTemplates.userId, userId))
		.orderBy(asc(scheduleTemplates.name))
		.all()
		.map((t) => ({ id: t.id, name: t.name, assetType: t.assetType, items: parseItems(t.items) }));
}

export function getTemplate(db: Db, userId: string, id: string): SavedTemplate | undefined {
	return listTemplates(db, userId).find((t) => t.id === id);
}

/**
 * The asset's active recurring items as template items. One-off items are left out (they do
 * not repeat), and day-based intervals are rounded to whole months, the unit templates use.
 */
export function templateItemsFromAsset(db: Db, assetId: string): TemplateItem[] {
	const assetMeters = db.select().from(meters).where(eq(meters.assetId, assetId)).all();
	const unitOf = new Map(assetMeters.map((m) => [m.id, m.unit]));
	const items = db
		.select()
		.from(scheduleItems)
		.where(and(eq(scheduleItems.assetId, assetId), eq(scheduleItems.active, true)))
		.orderBy(asc(scheduleItems.createdAt))
		.all();
	const result: TemplateItem[] = [];
	for (const item of items) {
		if (item.oneOff) continue;
		const unit = item.meterId ? unitOf.get(item.meterId) : undefined;
		const t: TemplateItem = { name: item.name, category: item.category };
		if (item.meterInterval && unit === 'mi') t.miles = item.meterInterval;
		if (item.meterInterval && unit === 'km') t.km = item.meterInterval;
		if (item.meterInterval && unit === 'h') t.hours = item.meterInterval;
		if (item.timeInterval) {
			t.months =
				item.timeUnit === 'months'
					? item.timeInterval
					: Math.max(1, Math.round(item.timeInterval / 30));
		}
		if (item.partsSpec) t.partsSpec = item.partsSpec;
		if (item.notes) t.notes = item.notes;
		if (t.miles || t.km || t.hours || t.months) result.push(t);
	}
	return result;
}

export function saveTemplate(
	db: Db,
	userId: string,
	input: { name: string; assetType: AssetType; items: TemplateItem[] }
): string {
	if (input.items.length === 0)
		throw new UserError('This vehicle has no repeating schedule items to save.');
	return db
		.insert(scheduleTemplates)
		.values({
			userId,
			name: input.name,
			assetType: input.assetType,
			items: JSON.stringify(input.items)
		})
		.returning({ id: scheduleTemplates.id })
		.get().id;
}

export function deleteTemplate(db: Db, userId: string, id: string): void {
	db.delete(scheduleTemplates)
		.where(and(eq(scheduleTemplates.id, id), eq(scheduleTemplates.userId, userId)))
		.run();
}
