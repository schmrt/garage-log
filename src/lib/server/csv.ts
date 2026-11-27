// Builds CSV files for spreadsheet download. Quotes every field that needs it, and guards
// against spreadsheet formula injection (a cell starting with "=" could run in Excel).

function cell(value: string | number | null | undefined): string {
	if (value == null) return '';
	let text = String(value);
	// A leading =, +, - or @ makes Excel and Sheets treat text as a formula. Numbers are safe.
	if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
	return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
	// Windows line endings and a byte-order mark so Excel opens UTF-8 text correctly.
	return '﻿' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** A download response with a safe file name. */
export function csvResponse(fileName: string, body: string): Response {
	const safe = fileName.replace(/[^\w.-]+/g, '-');
	return new Response(body, {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="${safe}"`
		}
	});
}

/** Cents to a plain "1234.56" for spreadsheets (no currency symbol, no thousands separator). */
export function centsToPlain(cents: number): string {
	return (cents / 100).toFixed(2);
}
