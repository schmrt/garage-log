// Expenses: money spent on an asset, in categories. A service record's cost is stored here
// once, linked to the record, so it is never kept in two places.

import { and, asc, desc, eq, gte, inArray, lte, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import {
	CATEGORY_FOR_TYPE,
	DEFAULT_EXPENSE_CATEGORIES,
	SERVICE_TYPES,
	type ServiceType
} from '../schedule-types.ts';
import { normalizeTags } from '../tags.ts';
import { removeFilesFor } from './attachments.ts';
import type { Db } from './db/index.ts';
import { expenseCategories, expenses } from './db/schema.ts';
import { field } from './forms.ts';
import { indexExpense, removeFromIndex } from './search.ts';

export type Expense = typeof expenses.$inferSelect;

export const expenseSchema = z.object({
	date: field.date('Date'),
	category: field.requiredText('Category', 40),
	amountCents: z.preprocess(
		(v) => (typeof v === 'string' ? v.replace(/[^\d.-]/g, '') : v),
		z.coerce
			.number({ error: 'Amount must be a number.' })
			.min(0, 'Amount cannot be negative.')
			.max(10_000_000, 'That amount is too large.')
			.transform((n) => Math.round(n * 100))
	),
	vendor: field.text(100),
	note: field.text(1000),
	type: z.preprocess((v) => (v === '' ? undefined : v), z.enum(SERVICE_TYPES).optional()),
	tags: field.text(400).transform(normalizeTags)
});
export type ExpenseInput = z.infer<typeof expenseSchema>;

/** The built-in categories plus any the user added, in that order. */
export function categoriesFor(db: Db, userId: string): string[] {
	const custom = db
		.select({ name: expenseCategories.name })
		.from(expenseCategories)
		.where(eq(expenseCategories.userId, userId))
		.orderBy(asc(expenseCategories.name))
		.all()
		.map((r) => r.name);
	return [
		...DEFAULT_EXPENSE_CATEGORIES,
		...custom.filter((c) => !(DEFAULT_EXPENSE_CATEGORIES as readonly string[]).includes(c))
	];
}

/** Remembers a category the user typed that is not in their list yet. */
export function rememberCategory(db: Db, userId: string, name: string): void {
	if ((DEFAULT_EXPENSE_CATEGORIES as readonly string[]).includes(name)) return;
	db.insert(expenseCategories).values({ userId, name }).onConflictDoNothing().run();
}

export function createExpense(
	db: Db,
	assetId: string,
	userId: string,
	currency: string,
	input: ExpenseInput
): Expense {
	rememberCategory(db, userId, input.category);
	const row = db
		.insert(expenses)
		.values({ assetId, currency, ...input, type: input.type ?? null })
		.returning()
		.get();
	indexExpense(db, row.id);
	return row;
}

export function updateExpense(
	db: Db,
	assetId: string,
	expenseId: string,
	userId: string,
	input: ExpenseInput
): void {
	rememberCategory(db, userId, input.category);
	db.update(expenses)
		.set({ ...input, type: input.type ?? null })
		.where(and(eq(expenses.id, expenseId), eq(expenses.assetId, assetId)))
		.run();
	indexExpense(db, expenseId);
}

export function getExpense(db: Db, assetId: string, expenseId: string): Expense | undefined {
	return db
		.select()
		.from(expenses)
		.where(and(eq(expenses.id, expenseId), eq(expenses.assetId, assetId)))
		.get();
}

export function deleteExpense(db: Db, dataDir: string, assetId: string, expenseId: string): void {
	const e = getExpense(db, assetId, expenseId);
	if (!e) return;
	removeFilesFor(db, dataDir, { expenseId: e.id });
	db.delete(expenses).where(eq(expenses.id, e.id)).run();
	removeFromIndex(db, 'expense', e.id);
}

export function expenseForServiceRecord(db: Db, serviceRecordId: string): Expense | undefined {
	return db.select().from(expenses).where(eq(expenses.serviceRecordId, serviceRecordId)).get();
}

/** The type that best describes a mix of work: any upgrade wins, then any repair, else service. */
export function mainType(types: ServiceType[]): ServiceType {
	if (types.includes('upgrade')) return 'upgrade';
	if (types.includes('repair')) return 'repair';
	return 'service';
}

/**
 * Keeps a service record's cost in step with the record: creates, updates or removes its one
 * linked expense. A category the user changed on the expense page is kept.
 */
export function syncServiceCost(
	db: Db,
	record: { id: string; assetId: string; date: string; performedBy: string; shopName: string },
	lines: { description: string; type: ServiceType }[],
	cost: { amountCents: number | null; currency: string }
): void {
	const existing = expenseForServiceRecord(db, record.id);
	if (cost.amountCents == null) {
		if (existing) {
			db.delete(expenses).where(eq(expenses.id, existing.id)).run();
			removeFromIndex(db, 'expense', existing.id);
		}
		return;
	}
	const type = mainType(lines.map((l) => l.type));
	const values = {
		date: record.date,
		amountCents: cost.amountCents,
		vendor: record.performedBy === 'shop' ? record.shopName : '',
		note: lines
			.map((l) => l.description)
			.join(', ')
			.slice(0, 1000),
		type
	};
	if (existing) {
		db.update(expenses).set(values).where(eq(expenses.id, existing.id)).run();
		indexExpense(db, existing.id);
	} else {
		const row = db
			.insert(expenses)
			.values({
				assetId: record.assetId,
				serviceRecordId: record.id,
				currency: cost.currency,
				category: CATEGORY_FOR_TYPE[type],
				...values
			})
			.returning()
			.get();
		indexExpense(db, row.id);
	}
}

// ---------------------------------------------------------------- Lists and filters

export type ExpenseFilters = {
	from?: string;
	to?: string;
	category?: string;
	type?: ServiceType | 'none';
	tag?: string;
};

/** Reads list filters from a page's query string, ignoring anything malformed. */
export function filtersFromUrl(url: URL): ExpenseFilters {
	const p = url.searchParams;
	const date = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
	const type = p.get('type');
	return {
		from: date(p.get('from')),
		to: date(p.get('to')),
		category: p.get('category') || undefined,
		type:
			type && ([...SERVICE_TYPES, 'none'] as string[]).includes(type)
				? (type as ExpenseFilters['type'])
				: undefined,
		tag: normalizeTags(p.get('tag') ?? '').split(' ')[0] || undefined
	};
}

/** SQL condition for a stored tags string containing one tag. */
export function hasTag(column: SQL | typeof expenses.tags, tag: string): SQL {
	return sql`(' ' || ${column} || ' ') LIKE ${`% ${tag} %`}`;
}

export function listExpenses(db: Db, assetIds: string[], filters: ExpenseFilters = {}): Expense[] {
	if (assetIds.length === 0) return [];
	const conditions = [inArray(expenses.assetId, assetIds)];
	if (filters.from) conditions.push(gte(expenses.date, filters.from));
	if (filters.to) conditions.push(lte(expenses.date, filters.to));
	if (filters.category) conditions.push(eq(expenses.category, filters.category));
	if (filters.type === 'none') conditions.push(sql`${expenses.type} IS NULL`);
	else if (filters.type) conditions.push(eq(expenses.type, filters.type));
	if (filters.tag) conditions.push(hasTag(expenses.tags, filters.tag));
	return db
		.select()
		.from(expenses)
		.where(and(...conditions))
		.orderBy(desc(expenses.date), desc(expenses.createdAt))
		.all();
}

/** Adds up amounts per currency. Usually one currency; never converted between currencies. */
export function totalsByCurrency(
	rows: { amountCents: number; currency: string }[]
): { currency: string; cents: number }[] {
	const sums = new Map<string, number>();
	for (const r of rows) sums.set(r.currency, (sums.get(r.currency) ?? 0) + r.amountCents);
	return [...sums.entries()].map(([currency, cents]) => ({ currency, cents }));
}
