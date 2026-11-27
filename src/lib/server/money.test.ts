// Tests for Phase 3: expenses and service costs, attachments, search, tags, reports and CSV.
// The report figures are checked against sample data worked out by hand in the comments.

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { normalizeTags } from '../tags.ts';
import { createAsset, deleteAssetCompletely } from './assets.ts';
import {
	addAttachments,
	deleteAttachment,
	listForExpense,
	listForServiceRecord,
	prepareFile,
	sweepOrphanFiles
} from './attachments.ts';
import { assetShares } from './db/schema.ts';
import { toCsv } from './csv.ts';
import {
	categoriesFor,
	createExpense,
	deleteExpense,
	expenseForServiceRecord,
	expenseSchema,
	listExpenses,
	mainType
} from './expenses.ts';
import { addReading, listMeters } from './meters.ts';
import { costSnapshot, monthsBetween, spendReport } from './reports.ts';
import { knownTags, rebuildSearchIndex, search, toFtsQuery } from './search.ts';
import {
	createServiceRecord,
	deleteServiceRecord,
	updateServiceRecord,
	type ServiceInput
} from './service.ts';
import { insertUser, makeTestDb, type TestDb } from './test-helpers.ts';

let t: TestDb;
beforeEach(() => (t = makeTestDb()));
afterEach(() => t.cleanup());

function setup() {
	const user = insertUser(t, 'owner');
	const car = createAsset(
		t.db,
		user.id,
		{ type: 'car', name: 'Civic', meterUnit: 'mi', meterValue: 10_000 },
		'2026-01-01'
	);
	return { user, car, odometer: listMeters(t.db, car.id)[0] };
}

function service(overrides: Partial<ServiceInput> = {}): ServiceInput {
	return {
		date: '2026-03-10',
		performedBy: 'shop',
		shopName: 'Corner Garage',
		notes: '',
		tags: '',
		costCents: 8999,
		readings: [],
		lines: [
			{
				scheduleItemId: null,
				description: 'Oil change',
				type: 'service',
				parts: 'Filter 04152-YZZA1'
			}
		],
		...overrides
	};
}

const expense = (raw: Record<string, string>) =>
	expenseSchema.parse({ vendor: '', note: '', type: '', tags: '', ...raw });

describe('service costs become one expense', () => {
	it('creates exactly one linked expense, kept in step with the record', () => {
		const { car } = setup();
		const { record } = createServiceRecord(t.db, car.id, service(), 'USD');
		let all = listExpenses(t.db, [car.id]);
		expect(all).toHaveLength(1);
		expect(all[0]).toMatchObject({
			serviceRecordId: record.id,
			amountCents: 8999,
			currency: 'USD',
			category: 'Maintenance',
			type: 'service',
			vendor: 'Corner Garage',
			date: '2026-03-10'
		});

		// Editing the record updates the same expense; no second one appears.
		updateServiceRecord(
			t.db,
			car.id,
			record.id,
			service({ costCents: 12_000, date: '2026-03-11' }),
			'USD'
		);
		all = listExpenses(t.db, [car.id]);
		expect(all).toHaveLength(1);
		expect(all[0]).toMatchObject({ amountCents: 12_000, date: '2026-03-11' });

		// Clearing the cost removes it; deleting the record would too.
		updateServiceRecord(t.db, car.id, record.id, service({ costCents: null }), 'USD');
		expect(listExpenses(t.db, [car.id])).toHaveLength(0);
	});

	it('goes when the record is deleted', () => {
		const { car } = setup();
		const { record } = createServiceRecord(t.db, car.id, service(), 'USD');
		deleteServiceRecord(t.db, t.dir, car.id, record.id);
		expect(expenseForServiceRecord(t.db, record.id)).toBeUndefined();
		expect(listExpenses(t.db, [car.id])).toHaveLength(0);
	});

	it('takes its type from the work: any upgrade, then any repair, else service', () => {
		expect(mainType(['service', 'repair'])).toBe('repair');
		expect(mainType(['service', 'upgrade', 'repair'])).toBe('upgrade');
		expect(mainType(['service'])).toBe('service');
		const { car } = setup();
		createServiceRecord(
			t.db,
			car.id,
			service({
				lines: [{ scheduleItemId: null, description: 'Lift kit', type: 'upgrade', parts: '' }]
			}),
			'USD'
		);
		expect(listExpenses(t.db, [car.id])[0]).toMatchObject({
			type: 'upgrade',
			category: 'Parts and upgrades'
		});
	});
});

describe('expenses', () => {
	it('parses money as typed and remembers new categories per user', () => {
		const { user, car } = setup();
		const input = expense({ date: '2026-02-01', category: 'Detailing', amountCents: '$1,234.50' });
		expect(input.amountCents).toBe(123_450);
		createExpense(t.db, car.id, user.id, 'USD', input);
		expect(categoriesFor(t.db, user.id)).toContain('Detailing');
		expect(categoriesFor(t.db, insertUser(t, 'other').id)).not.toContain('Detailing');
	});

	it('filters by date, category, type and tag', () => {
		const { user, car } = setup();
		const add = (raw: Record<string, string>) =>
			createExpense(t.db, car.id, user.id, 'USD', expense(raw));
		add({ date: '2026-01-05', category: 'Insurance', amountCents: '100' });
		add({
			date: '2026-02-05',
			category: 'Repair',
			amountCents: '200',
			type: 'repair',
			tags: 'Winter'
		});
		add({ date: '2026-03-05', category: 'Fuel', amountCents: '50' });
		const names = (f: Parameters<typeof listExpenses>[2]) =>
			listExpenses(t.db, [car.id], f).map((e) => e.category);
		expect(names({ from: '2026-02-01' })).toEqual(['Fuel', 'Repair']);
		expect(names({ to: '2026-01-31' })).toEqual(['Insurance']);
		expect(names({ category: 'Fuel' })).toEqual(['Fuel']);
		expect(names({ type: 'repair' })).toEqual(['Repair']);
		expect(names({ type: 'none' })).toEqual(['Fuel', 'Insurance']);
		expect(names({ tag: 'winter' })).toEqual(['Repair']);
	});
});

describe('reports (hand-checked sample data)', () => {
	it('totals by month, year, category and type, and cost per mile', () => {
		const { user, car, odometer } = setup();
		// Odometer: 10,000 on 1 Jan; 12,000 on 31 Mar.  → 2,000 mi in Q1.
		addReading(t.db, odometer.id, { date: '2026-03-31', value: 12_000 });
		const add = (date: string, category: string, amount: string, type = '') =>
			createExpense(
				t.db,
				car.id,
				user.id,
				'USD',
				expense({ date, category, amountCents: amount, type })
			);
		add('2026-01-10', 'Insurance', '120.00'); //        Jan: 120.00
		add('2026-01-20', 'Fuel', '45.50'); //              Jan: +45.50 = 165.50
		add('2026-03-02', 'Repair', '300.00', 'repair'); // Mar: 300.00
		add('2026-03-15', 'Fuel', '54.50'); //              Mar: +54.50 = 354.50
		add('2025-12-31', 'Fuel', '999.00'); //              outside the period
		createServiceRecord(t.db, car.id, service({ date: '2026-02-14', costCents: 8000 }), 'USD'); // Feb: 80.00

		const r = spendReport(t.db, [car.id], '2026-01-01', '2026-03-31');
		expect(r.total).toEqual([{ currency: 'USD', cents: 60_000 }]); // 165.50 + 80 + 354.50 = 600.00
		expect(r.byMonth.map((m) => [m.key, m.cents])).toEqual([
			['2026-01', 16_550],
			['2026-02', 8000],
			['2026-03', 35_450]
		]);
		expect(r.byYear).toEqual([{ key: '2026', currency: 'USD', cents: 60_000 }]);
		expect(r.byCategory.map((c) => [c.key, c.cents])).toEqual([
			['Repair', 30_000],
			['Insurance', 12_000],
			['Fuel', 10_000], // 45.50 + 54.50
			['Maintenance', 8000]
		]);
		expect(Object.fromEntries(r.byType.map((x) => [x.key, x.cents]))).toEqual({
			repair: 30_000,
			other: 22_000,
			service: 8000
		});
		// 600.00 over 2,000 mi = 30 cents a mile.
		expect(r.perAsset[0]).toMatchObject({ distance: 2000, unit: 'mi', perUnitCents: 30 });
	});

	it('fills empty months and gives the asset cost snapshot', () => {
		expect(monthsBetween('2025-11-15', '2026-02-01')).toEqual([
			'2025-11',
			'2025-12',
			'2026-01',
			'2026-02'
		]);
		const { user, car, odometer } = setup();
		addReading(t.db, odometer.id, { date: '2026-06-01', value: 15_000 });
		const add = (date: string, amount: string) =>
			createExpense(
				t.db,
				car.id,
				user.id,
				'USD',
				expense({ date, category: 'Fuel', amountCents: amount })
			);
		add('2025-06-01', '500');
		add('2026-02-01', '250');
		const [snap] = costSnapshot(t.db, car.id, '2026-06-02');
		expect(snap).toMatchObject({ currency: 'USD', thisYear: 25_000, lifetime: 75_000 });
		// 750.00 over 5,000 mi = 15 cents a mile.
		expect(snap.perUnit).toEqual({ cents: 15, unit: 'mi' });
	});
});

describe('attachments', () => {
	const png = () =>
		sharp({ create: { width: 900, height: 600, channels: 3, background: '#4a4' } })
			.png()
			.toBuffer();
	const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

	it('accepts images and PDFs by content and rejects other files', async () => {
		const image = await prepareFile('receipt.PNG', await png());
		expect(image).toMatchObject({ fileName: 'receipt.png', mimeType: 'image/png' });
		expect(image.thumbnail).not.toBeNull();
		const doc = await prepareFile('manual.pdf', pdf);
		expect(doc).toMatchObject({ mimeType: 'application/pdf', thumbnail: null });
		await expect(prepareFile('evil.pdf', Buffer.from('<script>alert(1)</script>'))).rejects.toThrow(
			/not a JPEG/
		);
		await expect(prepareFile('empty.jpg', Buffer.alloc(0))).rejects.toThrow(/empty/);
	});

	it('shows a service record’s files on its expense, and removes them with the record', async () => {
		const { car } = setup();
		const { record } = createServiceRecord(t.db, car.id, service(), 'USD');
		const [file] = await addAttachments(
			t.db,
			t.dir,
			{ assetId: car.id, serviceRecordId: record.id },
			[{ name: 'invoice.pdf', bytes: pdf }]
		);
		const stored = path.join(t.dir, 'uploads', 'assets', car.id, 'files', `${file.id}.pdf`);
		expect(fs.existsSync(stored)).toBe(true);

		const linked = expenseForServiceRecord(t.db, record.id)!;
		expect(listForExpense(t.db, linked.id).map((f) => f.id)).toEqual([file.id]);
		expect(listForServiceRecord(t.db, record.id)).toHaveLength(1);

		deleteServiceRecord(t.db, t.dir, car.id, record.id);
		expect(fs.existsSync(stored)).toBe(false);
		expect(listForServiceRecord(t.db, record.id)).toHaveLength(0);
	});

	it('deletes files with their expense or on their own, and sweeps up strays', async () => {
		const { user, car } = setup();
		const e = createExpense(
			t.db,
			car.id,
			user.id,
			'USD',
			expense({ date: '2026-01-01', category: 'Fuel', amountCents: '10' })
		);
		const [a, b] = await addAttachments(t.db, t.dir, { assetId: car.id, expenseId: e.id }, [
			{ name: 'a.png', bytes: await png() },
			{ name: 'b.pdf', bytes: pdf }
		]);
		const dir = path.join(t.dir, 'uploads', 'assets', car.id, 'files');
		deleteAttachment(t.db, t.dir, car.id, a.id);
		expect(fs.readdirSync(dir)).toEqual([`${b.id}.pdf`]);
		deleteExpense(t.db, t.dir, car.id, e.id);
		expect(fs.readdirSync(dir)).toEqual([]);

		fs.writeFileSync(path.join(dir, 'leftover.pdf'), 'x');
		expect(sweepOrphanFiles(t.db, t.dir)).toBe(1);
	});

	it('saves nothing if any file in a batch is bad', async () => {
		const { car } = setup();
		await expect(
			addAttachments(t.db, t.dir, { assetId: car.id }, [
				{ name: 'good.pdf', bytes: pdf },
				{ name: 'bad.exe', bytes: Buffer.from('MZ...') }
			])
		).rejects.toThrow(/bad.exe/);
		expect(fs.existsSync(path.join(t.dir, 'uploads', 'assets', car.id, 'files'))).toBe(false);
	});
});

describe('search and tags', () => {
	it('cleans tags', () => {
		expect(normalizeTags('Winter, DIY  #brakes winter')).toBe('winter diy brakes');
		expect(normalizeTags('  ')).toBe('');
		expect(normalizeTags('a/b c&d')).toBe('ab cd');
	});

	it('makes safe search queries from anything typed', () => {
		expect(toFtsQuery('oil filt')).toBe('"oil"* "filt"*');
		// Quotes and brackets are stripped, then every word is quoted, so nothing is treated as syntax.
		expect(toFtsQuery('"); DROP TABLE x; --')).toBe('";"* "DROP"* "TABLE"* "x;"* "--"*');
		expect(toFtsQuery('   ')).toBeNull();
	});

	it('finds part numbers, vendors, notes, tags and file names, only on visible assets', async () => {
		const { user, car } = setup();
		const stranger = insertUser(t, 'stranger');
		const viewer = insertUser(t, 'viewer');
		t.db.insert(assetShares).values({ assetId: car.id, userId: viewer.id, role: 'viewer' }).run();

		createServiceRecord(
			t.db,
			car.id,
			service({ tags: 'winter', notes: 'Squeak from front left' }),
			'USD'
		);
		await addAttachments(t.db, t.dir, { assetId: car.id }, [
			{ name: 'Owners Manual.pdf', bytes: Buffer.from('%PDF-1.4 x') }
		]);
		createExpense(
			t.db,
			car.id,
			user.id,
			'USD',
			expense({ date: '2026-01-01', category: 'Fuel', amountCents: '40', vendor: 'Costco' })
		);

		const kinds = (who: string, q: string) =>
			search(t.db, who, q)
				.map((h) => h.kind)
				.sort();
		expect(kinds(user.id, '04152')).toEqual(['service']); // part number
		expect(kinds(user.id, 'corner')).toEqual(['expense', 'service']); // vendor on record and its expense
		expect(kinds(user.id, 'squeak')).toEqual(['service']); // notes
		expect(kinds(user.id, 'winter')).toEqual(['service']); // tag
		expect(kinds(user.id, 'manual')).toEqual(['file']); // file name
		expect(kinds(user.id, 'costco')).toEqual(['expense']);
		expect(kinds(user.id, 'civic')).toEqual(['asset']);
		expect(kinds(viewer.id, 'costco')).toEqual(['expense']); // shared
		expect(kinds(stranger.id, 'costco')).toEqual([]); // not shared

		expect(search(t.db, user.id, 'squeak')[0].snippet).toContain('\u0001Squeak\u0002');
		expect(knownTags(t.db, user.id)).toEqual(['winter']);
		expect(knownTags(t.db, stranger.id)).toEqual([]);

		// Rebuilding gives the same results, and deleting the asset empties them.
		rebuildSearchIndex(t.db);
		expect(kinds(user.id, 'costco')).toEqual(['expense']);
		deleteAssetCompletely(t.db, t.dir, car.id);
		expect(kinds(user.id, 'costco')).toEqual([]);
	});
});

describe('CSV', () => {
	it('quotes awkward values and blocks spreadsheet formulas', () => {
		const csv = toCsv(
			['a', 'b'],
			[
				['x,y', 'say "hi"'],
				['=1+1', 42],
				['-5 bolts', null]
			]
		);
		expect(csv).toBe('﻿a,b\r\n"x,y","say ""hi"""\r\n\'=1+1,42\r\n\'-5 bolts,\r\n');
	});
});
