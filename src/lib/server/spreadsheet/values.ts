// Turns messy spreadsheet cells into clean values: dates in several formats, money with
// currency symbols and separators, mileage with units typed in. Pure functions, well tested.

export type Cell = string | number | boolean | Date | null | undefined;
export type DateOrder = 'mdy' | 'dmy';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function ymd(y: number, m: number, d: number): string | null {
	if (y < 100) y += y < 70 ? 2000 : 1900; // "25" means 2025, "98" means 1998
	const date = new Date(Date.UTC(y, m - 1, d));
	if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d)
		return null;
	return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** The two numbers before the year in "03/04/2025"-style text, or null for other shapes. */
export function slashParts(text: string): [number, number] | null {
	const m = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\s*$/.exec(text);
	return m ? [Number(m[1]), Number(m[2])] : null;
}

/**
 * Works out whether "a/b/yyyy" dates in a column are month-first or day-first: a first number
 * above 12 means day-first, a second above 12 means month-first. Null when nothing decides it.
 */
export function detectDateOrder(cells: Cell[]): DateOrder | 'conflict' | null {
	let dmy = false;
	let mdy = false;
	for (const cell of cells) {
		if (typeof cell !== 'string') continue;
		const parts = slashParts(cell);
		if (!parts) continue;
		if (parts[0] > 12) dmy = true;
		if (parts[1] > 12) mdy = true;
	}
	if (dmy && mdy) return 'conflict';
	return dmy ? 'dmy' : mdy ? 'mdy' : null;
}

/**
 * A calendar date from a cell. Excel date cells arrive as Date objects; text may be
 * "2025-03-04", "3/4/2025", "04.03.2025", "Mar 4, 2025" or "4 March 2025".
 * `order` settles "3/4/2025"; without it such a date is reported as ambiguous.
 */
export function parseDate(
	cell: Cell,
	order: DateOrder | null
): { ok: string } | { ambiguous: true } | { error: string } {
	if (cell instanceof Date) {
		if (Number.isNaN(cell.getTime())) return { error: 'not a date' };
		// Excel dates are calendar days; read them in UTC so the day never shifts.
		return { ok: cell.toISOString().slice(0, 10) };
	}
	if (cell == null || cell === '') return { error: 'missing date' };
	const text = String(cell).trim();

	let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
	if (m) {
		const v = ymd(+m[1], +m[2], +m[3]);
		return v ? { ok: v } : { error: `"${text}" is not a real date` };
	}

	const parts = slashParts(text);
	if (parts) {
		const year = Number(/(\d{2}|\d{4})\s*$/.exec(text)![1]);
		const [a, b] = parts;
		// Only one reading is possible when one of the numbers is above 12.
		const effective: DateOrder | null = a > 12 ? 'dmy' : b > 12 ? 'mdy' : a === b ? 'mdy' : order;
		if (!effective) return { ambiguous: true };
		const v = effective === 'mdy' ? ymd(year, a, b) : ymd(year, b, a);
		return v ? { ok: v } : { error: `"${text}" is not a real date` };
	}

	// "Mar 4, 2025", "March 4 2025", "4 Mar 2025", "4-Mar-25"
	m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{2,4})$/i.exec(text) ?? null;
	if (m) {
		const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
		const v = month ? ymd(+m[3], month, +m[2]) : null;
		return v ? { ok: v } : { error: `"${text}" is not a date` };
	}
	m = /^(\d{1,2})[\s-]([a-z]{3})[a-z]*\.?[\s-](\d{2,4})$/i.exec(text);
	if (m) {
		const month = MONTHS.indexOf(m[2].toLowerCase()) + 1;
		const v = month ? ymd(+m[3], month, +m[1]) : null;
		return v ? { ok: v } : { error: `"${text}" is not a date` };
	}
	return { error: `"${text}" is not a date` };
}

/**
 * A plain number from "48,250 mi", "1.234,5 km", "$1,234.56", "€ 45,20" or 12345.
 * When both "," and "." appear, the last one is the decimal point; a lone "," followed by
 * exactly three digits is a thousands separator ("48,250"), otherwise a decimal ("45,20").
 */
export function parseNumber(cell: Cell): number | null {
	if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null;
	if (cell == null || typeof cell === 'boolean' || cell instanceof Date) return null;
	let text = String(cell)
		.trim()
		.replace(/[\s\u00a0']/g, '');
	const negative = /^\(.*\)$/.test(text) || text.startsWith('-');
	text = text.replace(/[^\d.,]/g, '');
	if (!text || !/\d/.test(text)) return null;
	const lastComma = text.lastIndexOf(',');
	const lastDot = text.lastIndexOf('.');
	if (lastComma >= 0 && lastDot >= 0) {
		const decimal = lastComma > lastDot ? ',' : '.';
		text = text.replace(decimal === ',' ? /\./g : /,/g, '').replace(',', '.');
	} else if (lastComma >= 0) {
		const groups = text.split(',');
		const thousands = groups.length > 1 && groups.slice(1).every((g) => g.length === 3);
		text = thousands ? text.replace(/,/g, '') : text.replace(',', '.');
	} else if (lastDot >= 0 && text.split('.').length > 2) {
		text = text.replace(/\./g, ''); // "1.234.567" uses dots for thousands
	}
	const value = Number(text);
	if (!Number.isFinite(value)) return null;
	return negative ? -value : value;
}

/** Money to whole cents, or null. */
export function parseMoneyCents(cell: Cell): number | null {
	const value = parseNumber(cell);
	return value == null ? null : Math.round(value * 100);
}

export function cellText(cell: Cell): string {
	if (cell == null) return '';
	if (cell instanceof Date) return cell.toISOString().slice(0, 10);
	return String(cell).trim();
}

export function isBlankRow(row: Cell[]): boolean {
	return row.every((c) => c == null || (typeof c === 'string' && c.trim() === ''));
}

/** A small CSV reader: quoted fields, doubled quotes, and comma, semicolon or tab separators. */
export function parseCsv(text: string): string[][] {
	text = text.replace(/^\uFEFF/, '');
	const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
	const counts = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length] as const);
	const delimiter = counts.sort((x, y) => y[1] - x[1])[0][0];
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (quoted) {
			if (ch === '"' && text[i + 1] === '"') {
				field += '"';
				i++;
			} else if (ch === '"') quoted = false;
			else field += ch;
		} else if (ch === '"' && field === '') quoted = true;
		else if (ch === delimiter) {
			row.push(field);
			field = '';
		} else if (ch === '\n' || ch === '\r') {
			if (ch === '\r' && text[i + 1] === '\n') i++;
			row.push(field);
			rows.push(row);
			row = [];
			field = '';
		} else field += ch;
	}
	if (field !== '' || row.length > 0) {
		row.push(field);
		rows.push(row);
	}
	return rows;
}
