// Checks submitted form data against a zod schema and returns either clean values
// or a message per field. Every form action uses this so input is always validated on the server.

import { fail, type ActionFailure } from '@sveltejs/kit';
import { z } from 'zod';
import { UserError } from './errors.ts';

export type FieldErrors = Record<string, string>;

/** What a failed action sends back to the page: messages plus what was typed, minus secrets. */
export type FormFailure = {
	errors: FieldErrors;
	values: Record<string, string>;
	message?: string;
};

/**
 * Turns FormData into a plain object (text fields only) and validates it.
 * Field names that end in "password" are never echoed back to the page.
 */
export function parseForm<S extends z.ZodType>(
	schema: S,
	formData: FormData
): { ok: true; data: z.infer<S> } | { ok: false; failure: ActionFailure<FormFailure> } {
	const raw: Record<string, string> = {};
	for (const [key, value] of formData.entries()) {
		if (typeof value === 'string') raw[key] = value;
	}
	const result = schema.safeParse(raw);
	if (result.success) return { ok: true, data: result.data };

	const errors: FieldErrors = {};
	for (const issue of result.error.issues) {
		const field = String(issue.path[0] ?? 'form');
		errors[field] ??= issue.message;
	}
	return { ok: false, failure: fail(400, { errors, values: safeValues(raw) }) };
}

/** Turns a UserError into the same failure shape; re-throws anything else (a real bug). */
export function failFromError(error: unknown, formData?: FormData): ActionFailure<FormFailure> {
	if (!(error instanceof UserError)) throw error;
	const raw: Record<string, string> = {};
	for (const [key, value] of formData?.entries() ?? []) {
		if (typeof value === 'string') raw[key] = value;
	}
	const errors: FieldErrors = error.field ? { [error.field]: error.message } : {};
	return fail(400, {
		errors,
		values: safeValues(raw),
		message: error.field ? undefined : error.message
	});
}

function safeValues(raw: Record<string, string>): Record<string, string> {
	const values: Record<string, string> = {};
	for (const [key, value] of Object.entries(raw)) {
		if (!key.toLowerCase().includes('password')) values[key] = value;
	}
	return values;
}

// ---- Reusable field rules. Empty text boxes arrive as "", so optional fields map "" to undefined.

const blankToUndefined = (value: unknown) =>
	typeof value === 'string' && value.trim() === '' ? undefined : value;

export const field = {
	text: (max = 200) => z.string().trim().max(max, `Keep it under ${max} characters.`),
	requiredText: (label: string, max = 200) =>
		z.string().trim().min(1, `${label} is required.`).max(max, `Keep it under ${max} characters.`),
	/** Accepts "12,345.6" or "12345" and returns a number; rejects negatives. */
	number: (label: string) =>
		z.preprocess(
			(value) => (typeof value === 'string' ? value.replace(/[,\s]/g, '') : value),
			z.coerce
				.number({ error: `${label} must be a number.` })
				.min(0, `${label} cannot be negative.`)
				.max(1e9, `${label} is too large.`)
		),
	optionalNumber: (label: string) => z.preprocess(blankToUndefined, field.number(label).optional()),
	/** A calendar date from <input type="date">, "YYYY-MM-DD". */
	date: (label: string) =>
		z
			.string()
			.regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be a date.`)
			.refine((value) => !Number.isNaN(Date.parse(value)), `${label} must be a real date.`),
	optionalDate: (label: string) => z.preprocess(blankToUndefined, field.date(label).optional()),
	/** Money typed as "1,234.56" or "$1234", stored as whole cents. */
	optionalMoneyCents: (label: string) =>
		z.preprocess(
			(value) => {
				const cleaned = blankToUndefined(value);
				return typeof cleaned === 'string' ? cleaned.replace(/[^\d.-]/g, '') : cleaned;
			},
			z.coerce
				.number({ error: `${label} must be an amount.` })
				.min(0, `${label} cannot be negative.`)
				.transform((amount) => Math.round(amount * 100))
				.optional()
		),
	checkbox: () => z.preprocess((value) => value === 'on' || value === 'true', z.boolean())
};
