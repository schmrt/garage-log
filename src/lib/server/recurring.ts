// Recurring expenses: a rule such as "insurance, $92, monthly from 2026-01-15" that creates an
// ordinary expense on each due date. A daily job and saving a rule both fill in dates up to today.

import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from './db/index.ts';
import { assets, expenseRules, expenses, RULE_FREQUENCIES } from './db/schema.ts';
import { expenseSchema, rememberCategory } from './expenses.ts';
import { field } from './forms.ts';
import { indexExpense } from './search.ts';
import { UserError } from './errors.ts';

export type ExpenseRule = typeof expenseRules.$inferSelect;
export type Frequency = (typeof RULE_FREQUENCIES)[number];

export const ruleSchema = z
	.object({
		category: field.requiredText('Category', 40),
		// Same rule as a one-off expense: required, not negative, stored as cents.
		amountCents: expenseSchema.shape.amountCents,
		vendor: field.text(100),
		note: field.text(1000),
		frequency: z.enum(RULE_FREQUENCIES),
		startDate: field.date('First date'),
		endDate: field.optionalDate('Last date')
	})
	.refine((r) => !r.endDate || r.endDate >= r.startDate, {
		message: 'The last date must be after the first.',
		path: ['endDate']
	});
export type RuleInput = z.infer<typeof ruleSchema>;

function ymd(y: number, m: number, d: number): string {
	return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * The n-th due date of a rule (n = 0 is the start date). Monthly dates keep the start's day,
 * moved back to the month's last day when it is shorter (31 Jan → 28 Feb → 31 Mar).
 */
export function occurrence(startDate: string, frequency: Frequency, n: number): string {
	const [y, m, d] = startDate.split('-').map(Number);
	if (frequency === 'weekly') {
		const date = new Date(Date.UTC(y, m - 1, d + 7 * n));
		return date.toISOString().slice(0, 10);
	}
	const months = n * (frequency === 'monthly' ? 1 : frequency === 'quarterly' ? 3 : 12);
	const index = m - 1 + months;
	const year = y + Math.floor(index / 12);
	const month = (index % 12) + 1;
	const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
	return ymd(year, month, Math.min(d, lastDay));
}

/** Due dates after `after` (exclusive) up to `through` (inclusive), in order. Pure. */
export function datesBetween(
	rule: { startDate: string; frequency: Frequency; endDate: string | null },
	after: string | null,
	through: string
): string[] {
	const last = rule.endDate && rule.endDate < through ? rule.endDate : through;
	const result: string[] = [];
	// A cap stops a mistyped year (0201 instead of 2021) from creating thousands of entries.
	for (let n = 0; n < 2000; n++) {
		const date = occurrence(rule.startDate, rule.frequency, n);
		if (date > last) break;
		if (!after || date > after) result.push(date);
	}
	return result;
}

/** The next date the rule will create an expense, or null once it has ended. */
export function nextDate(rule: ExpenseRule, today: string): string | null {
	const after =
		rule.generatedThrough && rule.generatedThrough > today ? rule.generatedThrough : today;
	for (let n = 0; n < 5000; n++) {
		const date = occurrence(rule.startDate, rule.frequency, n);
		if (rule.endDate && date > rule.endDate) return null;
		if (date > after) return date;
	}
	return null;
}

/**
 * Creates the expenses that have come due, for every active rule (or one asset's). Assets that
 * are archived or sold are skipped, so a sold car stops collecting insurance entries.
 * `generatedThrough` moves to today, so an entry the user deleted is never created again.
 */
export function generateDueExpenses(db: Db, today: string, assetId?: string): number {
	const rules = db
		.select({ rule: expenseRules })
		.from(expenseRules)
		.innerJoin(assets, eq(assets.id, expenseRules.assetId))
		.where(
			and(
				eq(expenseRules.active, true),
				eq(assets.status, 'active'),
				assetId ? eq(expenseRules.assetId, assetId) : undefined
			)
		)
		.all()
		.map((r) => r.rule);
	let created = 0;
	for (const rule of rules) {
		if (rule.generatedThrough && rule.generatedThrough >= today) continue;
		const dates = datesBetween(rule, rule.generatedThrough, today);
		db.transaction((tx) => {
			for (const date of dates) {
				const row = tx
					.insert(expenses)
					.values({
						assetId: rule.assetId,
						date,
						category: rule.category,
						amountCents: rule.amountCents,
						currency: rule.currency,
						vendor: rule.vendor,
						note: rule.note,
						expenseRuleId: rule.id
					})
					.returning({ id: expenses.id })
					.get();
				indexExpense(tx, row.id);
			}
			tx.update(expenseRules)
				.set({ generatedThrough: today })
				.where(eq(expenseRules.id, rule.id))
				.run();
		});
		created += dates.length;
	}
	return created;
}

export function listRules(db: Db, assetId: string): ExpenseRule[] {
	return db
		.select()
		.from(expenseRules)
		.where(eq(expenseRules.assetId, assetId))
		.orderBy(asc(expenseRules.category), asc(expenseRules.createdAt))
		.all();
}

export function getRule(db: Db, assetId: string, ruleId: string): ExpenseRule | undefined {
	return db
		.select()
		.from(expenseRules)
		.where(and(eq(expenseRules.id, ruleId), eq(expenseRules.assetId, assetId)))
		.get();
}

/** Saves a new rule and creates any entries already due (a start date in the past backfills). */
export function createRule(
	db: Db,
	assetId: string,
	userId: string,
	currency: string,
	input: RuleInput,
	today: string
): { rule: ExpenseRule; created: number } {
	if (datesBetween({ ...input, endDate: input.endDate ?? null }, null, today).length > 400)
		throw new UserError('That first date is too long ago.', 'startDate');
	rememberCategory(db, userId, input.category);
	const rule = db
		.insert(expenseRules)
		.values({ assetId, currency, ...input, endDate: input.endDate ?? null })
		.returning()
		.get();
	return { rule, created: generateDueExpenses(db, today, assetId) };
}

/** Changes a rule. Past entries are left as they were; only future ones follow the change. */
export function updateRule(
	db: Db,
	assetId: string,
	ruleId: string,
	input: RuleInput & { active: boolean },
	today: string
): void {
	db.update(expenseRules)
		.set({ ...input, endDate: input.endDate ?? null })
		.where(and(eq(expenseRules.id, ruleId), eq(expenseRules.assetId, assetId)))
		.run();
	generateDueExpenses(db, today, assetId);
}

/** Deletes a rule; the expenses it already created stay (their link is cleared). */
export function deleteRule(db: Db, assetId: string, ruleId: string): void {
	db.delete(expenseRules)
		.where(and(eq(expenseRules.id, ruleId), eq(expenseRules.assetId, assetId)))
		.run();
}
