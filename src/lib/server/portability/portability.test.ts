// Export and import. The key test is the spec's round trip: export a populated instance,
// import it into an empty one, export again, and the two exports match apart from the timestamp.

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAsset, listGarage, setHero } from '../assets.ts';
import { addAttachments } from '../attachments.ts';
import {
	assetShares,
	assets,
	attachments,
	expenseRules,
	expenses,
	fuelEntries
} from '../db/schema.ts';
import { createExpense, expenseSchema } from '../expenses.ts';
import { processHeroImage, saveHeroFiles } from '../images.ts';
import { addReading, listMeters } from '../meters.ts';
import { addChannel, saveRoute } from '../notify/settings.ts';
import { createScheduleItem, scheduleItemSchema, skipScheduleItem } from '../schedule.ts';
import { search } from '../search.ts';
import { createServiceRecord } from '../service.ts';
import { createFuelEntry, fuelSchema } from '../fuel.ts';
import { createRule, ruleSchema } from '../recurring.ts';
import { saveTemplate } from '../templates.ts';
import { addEntry, addGroup, listSpecs, setItemSpecs } from '../specs.ts';
import { addChecklistItem, createCard, setupBoard } from '../projects.ts';
import { componentSchema, createComponent, installComponent } from '../components.ts';
import { saveInspection, saveInspectionTemplate } from '../inspections.ts';
import { insertUser, makeTestDb, type TestDb } from '../test-helpers.ts';
import { writeExportZip } from './export.ts';
import { applyImport, ImportError, planImport, readExport, streamZip } from './import.ts';

let a: TestDb;
let b: TestDb;
beforeEach(() => {
	a = makeTestDb();
	b = makeTestDb();
});
afterEach(() => {
	a.cleanup();
	b.cleanup();
});

const PDF = Buffer.from('%PDF-1.4\nhello\n%%EOF');
const HOOK = 'https://discord.com/api/webhooks/1/secret-token';

/** An instance with a bit of everything: two users, a shared car with history, files, a channel. */
async function populate(t: TestDb) {
	const owner = insertUser(t, 'owner', 'admin');
	const friend = insertUser(t, 'friend');
	const car = createAsset(
		t.db,
		owner.id,
		{ type: 'car', name: 'Civic', meterUnit: 'mi', meterValue: 10_000 },
		'2026-01-01'
	);
	const meter = listMeters(t.db, car.id)[0];
	addReading(t.db, meter.id, { date: '2026-03-01', value: 12_000 });
	const item = createScheduleItem(
		t.db,
		car.id,
		scheduleItemSchema.parse({
			name: 'Oil',
			category: 'engine',
			meterId: meter.id,
			meterInterval: '5000',
			timeInterval: '6',
			notes: '',
			partsSpec: '5 qt'
		}),
		'2026-01-01'
	);
	skipScheduleItem(t.db, car.id, item.id, '2026-02-01');
	const { record } = createServiceRecord(
		t.db,
		car.id,
		{
			date: '2026-03-01',
			performedBy: 'shop',
			shopName: 'Corner',
			notes: 'n',
			tags: 'winter',
			costCents: 9000,
			readings: [{ meterId: meter.id, value: 12_000 }],
			lines: [{ scheduleItemId: item.id, description: 'Oil', type: 'service', parts: 'filter' }]
		},
		'USD'
	);
	const expense = createExpense(
		t.db,
		car.id,
		owner.id,
		'USD',
		expenseSchema.parse({
			date: '2026-02-01',
			category: 'Detailing',
			amountCents: '40',
			vendor: 'Spa',
			note: '',
			type: '',
			tags: ''
		})
	);
	await addAttachments(t.db, t.dir, { assetId: car.id, serviceRecordId: record.id }, [
		{ name: 'invoice.pdf', bytes: PDF }
	]);
	const png = await sharp({ create: { width: 50, height: 40, channels: 3, background: '#c33' } })
		.png()
		.toBuffer();
	await addAttachments(t.db, t.dir, { assetId: car.id, expenseId: expense.id }, [
		{ name: 'receipt.png', bytes: png }
	]);
	setHero(t.db, car.id, saveHeroFiles(t.dir, car.id, await processHeroImage(png)));
	// Phase 6: a fill-up (with its reading and expense), a recurring rule, a saved template.
	createFuelEntry(
		t.db,
		car.id,
		'USD',
		fuelSchema.parse({
			date: '2026-03-05',
			meterId: meter.id,
			odometer: '12300',
			volume: '11.2',
			volumeUnit: 'gal_us',
			totalCents: '41.50',
			fullTank: 'on',
			vendor: 'Shell',
			note: ''
		})
	);
	createRule(
		t.db,
		car.id,
		owner.id,
		'USD',
		ruleSchema.parse({
			category: 'Insurance',
			amountCents: '92',
			vendor: 'Acme',
			note: '',
			frequency: 'monthly',
			startDate: '2026-01-15'
		}),
		'2026-03-20'
	);
	saveTemplate(t.db, owner.id, {
		name: 'My car',
		assetType: 'car',
		items: [{ name: 'Oil', category: 'engine', miles: 5000, months: 6 }]
	});
	// Phase 6b: a spec linked to the oil item, a card with a checklist and a file, an installed
	// component with a schedule item on it, and an inspection.
	addGroup(t.db, car.id, 'Fluids');
	const group = listSpecs(t.db, car.id)[0];
	addEntry(t.db, car.id, group.id, { label: 'Engine oil', value: '4.4 qt', note: '' });
	setItemSpecs(t.db, car.id, item.id, [listSpecs(t.db, car.id)[0].entries[0].id]);
	setupBoard(t.db, car.id, owner.id);
	const card = createCard(t.db, car.id, 'USD', { title: 'Roof rack', notes: '**soon**' });
	addChecklistItem(t.db, car.id, card.id, 'Measure');
	await addAttachments(t.db, t.dir, { assetId: car.id, projectCardId: card.id }, [
		{ name: 'quote.pdf', bytes: PDF }
	]);
	const battery = createComponent(
		t.db,
		car.id,
		'USD',
		componentSchema.parse({
			name: 'Battery',
			type: 'battery',
			brand: '',
			partNumber: '',
			notes: ''
		})
	);
	installComponent(
		t.db,
		car.id,
		battery.id,
		car.id,
		{ date: '2026-03-01', logService: true },
		'USD'
	);
	saveInspection(t.db, car.id, { name: 'Pre-trip', date: '2026-03-02', notes: '' }, [
		{ label: 'Lights', result: 'pass', note: '' }
	]);
	saveInspectionTemplate(t.db, owner.id, { name: 'Winter', assetType: null, items: ['Chains'] });
	t.db.insert(assetShares).values({ assetId: car.id, userId: friend.id, role: 'viewer' }).run();
	const channel = addChannel(t.db, owner.id, { name: 'Garage', url: HOOK });
	saveRoute(t.db, owner.id, car.id, {
		enabled: true,
		channelId: channel.id,
		dueSoon: true,
		overdue: true,
		overdueRepeat: false,
		staleMeter: true,
		weeklyDigest: true
	});
	return { owner, friend, car };
}

/** Every entry of a zip, as text for JSON and base64 for everything else. */
async function zipContents(zipPath: string): Promise<Record<string, string>> {
	const out: Record<string, string> = {};
	await streamZip(zipPath, (name) => (bytes) => {
		out[name] = name.endsWith('.json')
			? Buffer.from(bytes).toString('utf8')
			: Buffer.from(bytes).toString('base64');
	});
	return out;
}

async function importZip(
	target: TestDb,
	zip: string,
	mode: 'merge' | 'copy' | 'restore',
	userId: string | null
) {
	const { data } = await readExport(zip);
	const plan = planImport(target.db, data, { mode, userId });
	await applyImport(target.db, target.dir, zip, plan, userId);
	return plan;
}

describe('round trip', () => {
	it('export → import into an empty instance → export again gives the same file', async () => {
		await populate(a);
		const first = await writeExportZip(
			a.db,
			a.dir,
			{ type: 'instance', includeSecrets: true },
			new Date('2026-06-01T00:00:00Z')
		);
		await importZip(b, first, 'restore', null);
		const second = await writeExportZip(
			b.db,
			b.dir,
			{ type: 'instance', includeSecrets: true },
			new Date('2026-06-02T00:00:00Z')
		);

		const one = await zipContents(first);
		const two = await zipContents(second);
		expect(Object.keys(two).sort()).toEqual(Object.keys(one).sort());
		expect(Object.keys(one).filter((k) => k.startsWith('files/'))).toHaveLength(6); // 2 pdfs, png + thumb, hero full + card
		const manifest = (s: string) => ({
			...(JSON.parse(s) as Record<string, unknown>),
			exportedAt: 'x'
		});
		expect(manifest(two['manifest.json'])).toEqual(manifest(one['manifest.json']));
		expect(two['data.json']).toBe(one['data.json']);
		for (const key of Object.keys(one).filter((k) => k.startsWith('files/')))
			expect(two[key]).toBe(one[key]);

		// The restored instance works: search finds imported records.
		const owner = b.sqlite.prepare("SELECT id FROM users WHERE username = 'owner'").get() as {
			id: string;
		};
		expect(search(b.db, owner.id, 'corner').length).toBeGreaterThan(0);
	});
});

describe('export scopes and secrets', () => {
	it('leaves webhook URLs out unless asked, and accounts out of personal exports', async () => {
		const { owner, car } = await populate(a);
		const instance = await readExport(
			await writeExportZip(a.db, a.dir, { type: 'instance', includeSecrets: false })
		);
		expect(instance.data.notificationChannels).toBeUndefined();
		expect(JSON.stringify(instance.data)).not.toContain('secret-token');

		const mine = await readExport(
			await writeExportZip(a.db, a.dir, { type: 'user', userId: owner.id })
		);
		expect(mine.data.users).toBeUndefined();
		expect(mine.data.assetShares).toBeUndefined();
		expect(mine.data.assets?.map((x) => x.id)).toEqual([car.id]);
		expect(mine.manifest.scope).toEqual({ type: 'user', includesSecrets: false });
	});
});

describe('import', () => {
	it('merging the same export again changes nothing', async () => {
		const { owner } = await populate(a);
		const zip = await writeExportZip(a.db, a.dir, { type: 'user', userId: owner.id });
		const { data } = await readExport(zip);
		const plan = planImport(a.db, data, { mode: 'merge', userId: owner.id });
		expect(plan.writes).toHaveLength(0);
		expect(plan.counts.assets).toEqual({ new: 0, update: 0, unchanged: 1 });
	});

	it('updates a record only when the incoming copy is newer', async () => {
		const { owner, car } = await populate(a);
		const zip = await writeExportZip(a.db, a.dir, { type: 'user', userId: owner.id });
		// Edit the car here after exporting: the export is now older, so it must not overwrite.
		a.sqlite
			.prepare(
				"UPDATE assets SET name = 'Local edit', updated_at = '2099-01-01T00:00:00.000Z' WHERE id = ?"
			)
			.run(car.id);
		await importZip(a, zip, 'merge', owner.id);
		expect(a.db.select().from(assets).all()[0].name).toBe('Local edit');
	});

	it('imports into another instance as the importing user’s own assets, with files', async () => {
		const { owner } = await populate(a);
		const zip = await writeExportZip(a.db, a.dir, { type: 'user', userId: owner.id });
		const someone = insertUser(b, 'someone');
		const plan = await importZip(b, zip, 'merge', someone.id);
		expect(plan.counts.assets).toEqual({ new: 1, update: 0, unchanged: 0 });
		const imported = b.db.select().from(assets).all();
		expect(imported[0].ownerId).toBe(someone.id);
		expect(listGarage(b.db, someone.id, { show: 'active' })).toHaveLength(1);
		const files = fs.readdirSync(path.join(b.dir, 'uploads', 'assets', imported[0].id), {
			recursive: true
		});
		expect(files.length).toBeGreaterThan(3);
	});

	it('"import as a copy" gives everything new IDs and leaves the original alone', async () => {
		const { owner, car } = await populate(a);
		const zip = await writeExportZip(a.db, a.dir, { type: 'user', userId: owner.id });
		await importZip(a, zip, 'copy', owner.id);
		const all = a.db.select().from(assets).all();
		expect(all).toHaveLength(2);
		const copy = all.find((x) => x.id !== car.id)!;
		expect(copy.name).toBe('Civic');
		// The copy's attachments point at the copy and their files exist under the new IDs.
		const copyFiles = a.db
			.select()
			.from(attachments)
			.all()
			.filter((f) => f.assetId === copy.id);
		expect(copyFiles).toHaveLength(3); // invoice, receipt and the card's quote
		for (const f of copyFiles) {
			const ext = f.mimeType === 'application/pdf' ? 'pdf' : 'png';
			expect(
				fs.existsSync(path.join(a.dir, 'uploads', 'assets', copy.id, 'files', `${f.id}.${ext}`))
			).toBe(true);
		}
		// Every expense was copied: the two entered by hand, the fill-up's and the recurring ones.
		const allExpenses = a.db.select().from(expenses).all();
		const copied = allExpenses.filter((e) => e.assetId === copy.id);
		expect(copied).toHaveLength(allExpenses.filter((e) => e.assetId === car.id).length);
		expect(copied.length).toBeGreaterThan(2);
		// Links inside the copy point at the copy's own fill-up and rule, not the originals.
		const fills = a.db.select().from(fuelEntries).all();
		const copyFill = fills.find((f) => f.assetId === copy.id)!;
		expect(copied.filter((e) => e.fuelEntryId === copyFill.id)).toHaveLength(1);
		const copyRule = a.db
			.select()
			.from(expenseRules)
			.all()
			.find((r) => r.assetId === copy.id)!;
		expect(copied.filter((e) => e.expenseRuleId === copyRule.id).length).toBeGreaterThan(0);
	});

	it('refuses to merge over an asset someone else owns here', async () => {
		const { owner } = await populate(a);
		const zip = await writeExportZip(a.db, a.dir, { type: 'user', userId: owner.id });
		const other = insertUser(a, 'other');
		const { data } = await readExport(zip);
		expect(() => planImport(a.db, data, { mode: 'merge', userId: other.id })).toThrow(
			/belongs to someone else/
		);
	});

	it('rejects a bad record by name and changes nothing', async () => {
		const { owner } = await populate(a);
		const zip = await writeExportZip(a.db, a.dir, { type: 'user', userId: owner.id });
		// Corrupt one reading inside the zip's data.json.
		const contents = await zipContents(zip);
		const data = JSON.parse(contents['data.json']) as { meterReadings: { value: unknown }[] };
		data.meterReadings[0].value = 'lots';
		const { zipSync, strToU8 } = await import('fflate');
		const broken = path.join(a.dir, 'broken.zip');
		fs.writeFileSync(
			broken,
			zipSync({
				'manifest.json': strToU8(contents['manifest.json']),
				'data.json': strToU8(JSON.stringify(data))
			})
		);
		await expect(readExport(broken)).rejects.toThrow(/meterReadings #1 .* field "value"/);

		fs.writeFileSync(path.join(a.dir, 'notzip.zip'), 'hello');
		await expect(readExport(path.join(a.dir, 'notzip.zip'))).rejects.toBeInstanceOf(ImportError);
	});
});

describe('backups', () => {
	it('a full backup restores on a fresh instance', async () => {
		const { owner } = await populate(a);
		const { writeBackupZip, DB_NAME_IN_BACKUP } = await import('../backup.ts');
		const { openDatabase } = await import('../db/index.ts');
		const zip = path.join(a.dir, 'backups', 'full.zip');
		await writeBackupZip(a.db, a.dir, zip);

		// "Restore": unzip into an empty data folder, then open it like the app would.
		const fresh = fs.mkdtempSync(path.join(a.dir, 'fresh-'));
		await streamZip(zip, (name) => (bytes) => {
			const target = path.join(fresh, name);
			fs.mkdirSync(path.dirname(target), { recursive: true });
			fs.writeFileSync(target, bytes);
		});
		const restored = openDatabase(path.join(fresh, DB_NAME_IN_BACKUP));
		const count = (table: string) =>
			(restored.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
		expect(count('assets')).toBe(1);
		expect(count('service_records')).toBe(2); // the oil change and the logged battery install
		expect(count('users')).toBe(2);
		const files = (dir: string) =>
			(fs.readdirSync(dir, { recursive: true }) as string[])
				.filter((f) => fs.statSync(path.join(dir, f)).isFile())
				.sort();
		expect(files(path.join(fresh, 'uploads'))).toEqual(files(path.join(a.dir, 'uploads')));
		expect(restored.sqlite.prepare('SELECT id FROM users WHERE username = ?').get('owner')).toEqual(
			{ id: owner.id }
		);
		restored.sqlite.close();
	});
});
