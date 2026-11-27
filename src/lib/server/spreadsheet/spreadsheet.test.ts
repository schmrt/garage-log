// Tests for spreadsheet import: tolerant parsing of dates, money and mileage; reading .xlsx
// and .csv; guessing the column mapping; ready / duplicate / invalid rows; re-import; undo.

import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAsset } from '../assets.ts';
import { listExpenses } from '../expenses.ts';
import { listFuel } from '../fuel.ts';
import { eq } from 'drizzle-orm';
import { assets } from '../db/schema.ts';
import { listMeters } from '../meters.ts';
import { createScheduleItem, listScheduleWithDue, scheduleItemSchema } from '../schedule.ts';
import { listServiceRecords } from '../service.ts';
import { insertUser, makeTestDb, type TestDb } from '../test-helpers.ts';
import {
	checkRows,
	guessMapping,
	importRows,
	readSpreadsheet,
	templateCsv,
	undoImport,
	type Settings,
	type Sheet
} from './importer.ts';
import { detectDateOrder, parseCsv, parseDate, parseMoneyCents, parseNumber } from './values.ts';

let t: TestDb;
const getAsset = (db: TestDb['db'], id: string) =>
	db.select().from(assets).where(eq(assets.id, id)).get();
beforeEach(() => (t = makeTestDb()));
afterEach(() => t.cleanup());

/** A minimal real .xlsx: one sheet, text cells (inline strings) and numbers. */
function makeXlsx(rows: (string | number)[][], extra: Record<string, Uint8Array> = {}): Buffer {
	const col = (i: number) => String.fromCharCode(65 + i);
	const cells = rows
		.map(
			(r, ri) =>
				`<row r="${ri + 1}">${r
					.map((v, ci) =>
						typeof v === 'number'
							? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>`
							: `<c r="${col(ci)}${ri + 1}" t="inlineStr"><is><t>${v}</t></is></c>`
					)
					.join('')}</row>`
		)
		.join('');
	return Buffer.from(
		zipSync({
			'[Content_Types].xml': strToU8(
				'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'
			),
			'_rels/.rels': strToU8(
				'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
			),
			'xl/workbook.xml': strToU8(
				'<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Log" sheetId="1" r:id="rId1"/></sheets></workbook>'
			),
			'xl/_rels/workbook.xml.rels': strToU8(
				'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'
			),
			'xl/worksheets/sheet1.xml': strToU8(
				`<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${cells}</sheetData></worksheet>`
			),
			...extra
		})
	);
}

describe('tolerant values', () => {
	it.each([
		['2025-03-04', null, '2025-03-04'],
		['3/4/2025', 'mdy', '2025-03-04'],
		['3/4/2025', 'dmy', '2025-04-03'],
		['25/3/2025', null, '2025-03-25'], // only day-first makes sense
		['3/25/25', null, '2025-03-25'],
		['04.03.2025', 'dmy', '2025-03-04'],
		['Mar 4, 2025', null, '2025-03-04'],
		['4 March 2025', null, '2025-03-04'],
		['4-Mar-98', null, '1998-03-04']
	] as const)('date %s (%s) → %s', (text, order, expected) => {
		expect(parseDate(text, order)).toEqual({ ok: expected });
	});

	it('asks when a date could be either way, and rejects nonsense', () => {
		expect(parseDate('03/04/2025', null)).toEqual({ ambiguous: true });
		expect(JSON.stringify(parseDate('31/02/2025', 'dmy'))).toMatch(/real date/);
		expect(JSON.stringify(parseDate('soon', null))).toMatch(/not a date/);
		expect(parseDate(new Date(Date.UTC(2025, 2, 4)), null)).toEqual({ ok: '2025-03-04' });
	});

	it('works out the date order from the whole column', () => {
		expect(detectDateOrder(['03/04/2025', '25/04/2025'])).toBe('dmy');
		expect(detectDateOrder(['03/04/2025', '04/25/2025'])).toBe('mdy');
		expect(detectDateOrder(['03/04/2025', '04/05/2025'])).toBeNull();
		expect(detectDateOrder(['25/04/2025', '04/25/2025'])).toBe('conflict');
	});

	it.each([
		['48,250 mi', 48_250],
		['1.234,5 km', 1234.5],
		['$1,234.56', 1234.56],
		['€ 45,20', 45.2],
		['12345', 12_345],
		['1.234.567', 1_234_567],
		['(12.50)', -12.5],
		['', null],
		['n/a', null]
	] as const)('number %s → %s', (text, expected) => {
		expect(parseNumber(text)).toBe(expected);
	});

	it('money becomes whole cents', () => {
		expect(parseMoneyCents('$89.99')).toBe(8999);
		expect(parseMoneyCents(12.345)).toBe(1235);
	});

	it('reads CSV with quotes and any common separator', () => {
		expect(parseCsv('a,b\r\n"x, y","say ""hi"""\n')).toEqual([
			['a', 'b'],
			['x, y', 'say "hi"']
		]);
		expect(parseCsv('﻿a;b\n1;2')).toEqual([
			['a', 'b'],
			['1', '2']
		]);
	});
});

describe('reading files', () => {
	it('reads an .xlsx and refuses macro workbooks', async () => {
		const sheets = await readSpreadsheet(
			'log.xlsx',
			makeXlsx([
				['Date', 'Miles'],
				['2025-03-04', 48250]
			])
		);
		expect(sheets[0].name).toBe('Log');
		expect(sheets[0].rows).toEqual([
			['Date', 'Miles'],
			['2025-03-04', 48250]
		]);
		const macro = makeXlsx([['a']], { 'xl/vbaProject.bin': new Uint8Array([1, 2, 3]) });
		await expect(readSpreadsheet('renamed.xlsx', macro)).rejects.toThrow(/macros/);
		await expect(readSpreadsheet('book.xlsm', macro)).rejects.toThrow(/without macros/);
	});

	it('the template has the expected columns', () => {
		expect(templateCsv('service').split('\r\n')[0]).toBe(
			'﻿Date,Vehicle,Mileage / hours,Work done,Cost,Shop,Parts,Kind,Notes'
		);
	});
});

describe('mapping and checking rows', () => {
	function setup() {
		const user = insertUser(t, 'u');
		const car = createAsset(
			t.db,
			user.id,
			{ type: 'car', name: 'Blue Civic', meterUnit: 'mi', meterValue: 40_000 },
			'2024-01-01'
		);
		const truck = createAsset(
			t.db,
			user.id,
			{ type: 'truck', name: 'Tacoma', meterUnit: 'mi', meterValue: 60_000 },
			'2024-01-01'
		);
		createScheduleItem(
			t.db,
			car.id,
			scheduleItemSchema.parse({
				name: 'Oil change',
				category: 'engine',
				meterId: listMeters(t.db, car.id)[0].id,
				meterInterval: '5000',
				timeInterval: '6',
				notes: '',
				partsSpec: ''
			}),
			'2024-01-01'
		);
		return { user, car, truck };
	}

	const sheet: Sheet = {
		name: 'Log',
		rows: [
			['My car log'],
			['Date', 'Car', 'Odometer', 'Description', 'Cost', 'Shop'],
			['03/02/2025', 'Blue Civic', '45,100 mi', 'Oil change', '$89.99', 'Corner Garage'],
			['15/06/2025', 'Tacoma', '62000', 'Brake pads', '310', ''],
			['', '', '', '', '', ''],
			['20/07/2025', 'Golf', '1000', 'Wash', '5', ''],
			['soon', 'Tacoma', '', 'Wipers', '', ''],
			['03/02/2025', 'Blue Civic', '45,100', 'Oil change', '89.99', 'Corner Garage']
		]
	};

	it('guesses the columns from the header words', () => {
		const mapping = guessMapping('service', sheet.rows[1] as string[]);
		expect(mapping).toMatchObject({
			date: 0,
			vehicle: 1,
			reading: 2,
			description: 3,
			cost: 4,
			shop: 5,
			parts: null
		});
	});

	it('marks each row ready, duplicate or invalid with a reason; import and undo', () => {
		const { user, car } = setup();
		const settings: Settings = {
			kind: 'service',
			sheet: 0,
			headerRow: 2,
			mapping: guessMapping('service', sheet.rows[1] as string[]),
			assetId: null,
			dateOrder: null, // "15/06/2025" in the column makes it day-first
			matchSchedule: true
		};
		const preview = checkRows(t.db, user.id, sheet, settings);
		expect(preview.rows.map((r) => [r.line, r.status, r.reason ?? ''])).toEqual([
			[3, 'ready', ''],
			[4, 'ready', ''],
			[6, 'invalid', 'No vehicle called "Golf" that you can edit'],
			[7, 'invalid', '"soon" is not a date'],
			[8, 'duplicate', 'Already here'] // same as row 3
		]);
		expect(preview.rows[0].value).toMatchObject({
			date: '2025-02-03',
			reading: 45_100,
			amountCents: 8999
		});

		const { batchId, count } = importRows(t.db, user.id, 'USD', 'log.xlsx', 'service', preview);
		expect(count).toBe(2);
		const history = listServiceRecords(t.db, car.id);
		expect(history).toHaveLength(1);
		expect(history[0].lines[0].scheduleItemId).not.toBeNull(); // matched "Oil change"
		expect(listExpenses(t.db, [car.id])).toHaveLength(1); // the cost, once
		const oil = listScheduleWithDue(t.db, car.id, '2025-03-01').find(
			(x) => x.item.name === 'Oil change'
		)!;
		expect(oil.due.lastDone).toMatchObject({
			date: '2025-02-03',
			meterValue: 45_100,
			kind: 'service'
		});

		// Importing the same file again finds nothing new.
		const again = checkRows(t.db, user.id, sheet, settings);
		expect(again.counts).toEqual({ ready: 0, duplicate: 3, invalid: 2 });

		// Undo removes everything that import created.
		expect(undoImport(t.db, t.dir, user.id, batchId)).toBe(2);
		expect(listServiceRecords(t.db, car.id)).toHaveLength(0);
		expect(listExpenses(t.db, [car.id])).toHaveLength(0);
		expect(() => undoImport(t.db, t.dir, user.id, batchId)).toThrow(/already undone/);
	});

	it('asks for the date order when the whole column is ambiguous', () => {
		const { user, car } = setup();
		const ambiguous: Sheet = {
			name: 'x',
			rows: [
				['Date', 'Miles'],
				['03/04/2025', 41000],
				['05/06/2025', 42000]
			]
		};
		const base: Settings = {
			kind: 'reading',
			sheet: 0,
			headerRow: 1,
			mapping: { date: 0, reading: 1, vehicle: null },
			assetId: car.id,
			dateOrder: null,
			matchSchedule: false
		};
		const first = checkRows(t.db, user.id, ambiguous, base);
		expect(first.needsDateOrder).toBe(true);
		expect(first.counts.invalid).toBe(2);
		const chosen = checkRows(t.db, user.id, ambiguous, { ...base, dateOrder: 'dmy' });
		expect(chosen.rows.map((r) => r.value?.date)).toEqual(['2025-04-03', '2025-06-05']);
		importRows(t.db, user.id, 'USD', 'x.csv', 'reading', chosen);
		expect(listMeters(t.db, car.id)[0].currentValue).toBe(42_000);
	});

	it('imports expenses into the chosen vehicle', () => {
		const { user, truck } = setup();
		const csv: Sheet = {
			name: 'CSV',
			rows: parseCsv(
				'When,Amount,Category,Payee\n2025-01-10,"$612.00",Insurance,State Farm\n2025-02-01,58.10,Fuel,Costco'
			)
		};
		const settings: Settings = {
			kind: 'expense',
			sheet: 0,
			headerRow: 1,
			mapping: guessMapping('expense', csv.rows[0] as string[]),
			assetId: truck.id,
			dateOrder: null,
			matchSchedule: false
		};
		const preview = checkRows(t.db, user.id, csv, settings);
		expect(preview.counts).toEqual({ ready: 2, duplicate: 0, invalid: 0 });
		importRows(t.db, user.id, 'USD', 'money.csv', 'expense', preview);
		expect(
			listExpenses(t.db, [truck.id]).map((e) => [e.category, e.amountCents, e.vendor])
		).toEqual([
			['Fuel', 5810, 'Costco'],
			['Insurance', 61_200, 'State Farm']
		]);
	});

	it('imports fill-ups with economy, skips repeats, and undoes cleanly', () => {
		const { user, car } = setup();
		const csv: Sheet = {
			name: 'CSV',
			rows: parseCsv(
				'Date,Odometer,Gallons,Total,Full,Station\n' +
					'2025-03-01,45000,10,35.00,yes,Shell\n' +
					'2025-03-10,45150,4,14.00,no,Shell\n' +
					'2025-03-20,45300,6,21.00,,Costco\n' +
					'2025-03-25,45400,,,yes,\n'
			)
		};
		const settings: Settings = {
			kind: 'fuel',
			sheet: 0,
			headerRow: 1,
			mapping: guessMapping('fuel', csv.rows[0] as string[]),
			assetId: car.id,
			dateOrder: null,
			matchSchedule: false
		};
		expect(settings.mapping).toMatchObject({ reading: 1, volume: 2, cost: 3, full: 4, shop: 5 });
		const preview = checkRows(t.db, user.id, csv, settings);
		expect(preview.counts).toEqual({ ready: 3, duplicate: 0, invalid: 1 });
		expect(preview.rows[3].reason).toBe('Fuel amount is empty');
		expect(preview.rows[1].value?.fullTank).toBe(false);
		const { batchId } = importRows(t.db, user.id, 'USD', 'fuel.csv', 'fuel', preview, 'gal_us');

		const { rows, average } = listFuel(t.db, car.id, 'mpg_us');
		expect(rows).toHaveLength(3);
		expect(average).toBeCloseTo(300 / 10); // 300 mi on 4 + 6 gal
		expect(listMeters(t.db, car.id)[0].currentValue).toBe(45_300);
		expect(listExpenses(t.db, [car.id]).filter((e) => e.category === 'Fuel')).toHaveLength(3);
		expect(getAsset(t.db, car.id)?.fuelEnabled).toBe(true);

		// The same file again: everything is already here.
		expect(checkRows(t.db, user.id, csv, settings).counts.duplicate).toBe(3);

		expect(undoImport(t.db, t.dir, user.id, batchId)).toBe(3);
		expect(listFuel(t.db, car.id, 'mpg_us').rows).toHaveLength(0);
		expect(listExpenses(t.db, [car.id])).toHaveLength(0);
		expect(listMeters(t.db, car.id)[0].currentValue).toBe(40_000);
	});
});
