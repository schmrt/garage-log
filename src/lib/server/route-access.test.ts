// "A viewer cannot change anything by any route." This test finds every form action and every
// POST/PUT/DELETE endpoint under src/routes/assets and src/routes/files automatically, calls each
// one as a viewer and as a stranger, and checks the database and stored files are unchanged.
// It also calls each one as the owner, to prove the calls are real and would change things.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

// Point the app's config at a scratch folder before any module reads it.
const dataRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'garage-log-routes-'));
process.env.DATA_DIR = dataRoot;
// Vitest sets BASE_URL to "/" for its own use, which is not a valid value for ours.
process.env.BASE_URL = '';

const { setSharedConnection } = await import('./db/index.ts');
const { makeTestDb, insertUser } = await import('./test-helpers.ts');
const { createAsset } = await import('./assets.ts');
const { listMeters, addReading, addMeter } = await import('./meters.ts');
const sharp = (await import('sharp')).default;
const PNG = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#888' } })
	.png()
	.toBuffer();
const { createScheduleItem, scheduleItemSchema } = await import('./schedule.ts');
const { createServiceRecord } = await import('./service.ts');
const { createExpense, expenseSchema } = await import('./expenses.ts');
const { addAttachments } = await import('./attachments.ts');
const { createFuelEntry, fuelSchema } = await import('./fuel.ts');
const { createRule, ruleSchema } = await import('./recurring.ts');
const { addGroup, addEntry, listSpecs } = await import('./specs.ts');
const projects = await import('./projects.ts');
const { createComponent, installComponent, componentSchema } = await import('./components.ts');
const { saveInspection } = await import('./inspections.ts');
const { assetShares, boardColumns } = await import('./db/schema.ts');
const { eq } = await import('drizzle-orm');
const { toPublicUser } = await import('./users.ts');

type Module = Record<string, unknown>;
// import.meta.glob is a Vite feature: it loads every matching file at build time.
const allPageModules = import.meta.glob<Module>('/src/routes/{assets,files}/**/+page.server.ts', {
	eager: true
});
// "Add vehicle" creates the user's own asset, so it is not about someone else's asset.
const pageModules = Object.fromEntries(
	Object.entries(allPageModules).filter(([file]) => !file.includes('/assets/new/'))
);
const endpointModules = import.meta.glob<Module>('/src/routes/{assets,files}/**/+server.ts', {
	eager: true
});

afterAll(() => fs.rmSync(dataRoot, { recursive: true, force: true }));

const PDF = Buffer.from('%PDF-1.4\n%%EOF');

/**
 * A fresh database with one asset that has a bit of everything, shared with a viewer.
 * `emptyBoard` leaves the project board unset, for the one action that only works on an empty board.
 */
async function world(options: { emptyBoard?: boolean } = {}) {
	const t = makeTestDb();
	setSharedConnection(t);
	const owner = insertUser(t, 'owner');
	const viewer = insertUser(t, 'viewer');
	const stranger = insertUser(t, 'stranger');
	const asset = createAsset(
		t.db,
		owner.id,
		{ type: 'car', name: 'Civic', meterUnit: 'mi', meterValue: 1000 },
		'2026-01-01'
	);
	const meter = listMeters(t.db, asset.id)[0];
	// A second meter, so deleting one is allowed.
	addMeter(t.db, asset.id, { name: 'Hours', unit: 'h' });
	const reading = addReading(t.db, meter.id, { date: '2026-02-01', value: 1500 }).reading;
	const item = createScheduleItem(
		t.db,
		asset.id,
		scheduleItemSchema.parse({
			name: 'Oil',
			category: 'engine',
			meterId: meter.id,
			meterInterval: '5000',
			timeInterval: '6',
			notes: '',
			partsSpec: ''
		}),
		'2026-01-01'
	);
	const { record } = createServiceRecord(t.db, asset.id, {
		date: '2026-02-01',
		performedBy: 'self',
		shopName: '',
		notes: '',
		tags: '',
		costCents: 1000,
		readings: [],
		lines: [{ scheduleItemId: item.id, description: 'Oil', type: 'service', parts: '' }]
	});
	const expense = createExpense(
		t.db,
		asset.id,
		owner.id,
		'USD',
		expenseSchema.parse({
			date: '2026-02-02',
			category: 'Fuel',
			amountCents: '20',
			vendor: '',
			note: '',
			type: '',
			tags: ''
		})
	);
	const [file] = await addAttachments(t.db, dataRoot, { assetId: asset.id }, [
		{ name: 'a.pdf', bytes: PDF }
	]);
	const { entry: fuel } = createFuelEntry(
		t.db,
		asset.id,
		'USD',
		fuelSchema.parse({
			date: '2026-02-05',
			meterId: meter.id,
			odometer: '1650',
			volume: '9',
			volumeUnit: 'gal_us',
			totalCents: '27',
			fullTank: 'on',
			vendor: '',
			note: ''
		})
	);
	const { rule } = createRule(
		t.db,
		asset.id,
		owner.id,
		'USD',
		ruleSchema.parse({
			category: 'Insurance',
			amountCents: '90',
			vendor: '',
			note: '',
			frequency: 'monthly',
			startDate: '2026-01-15'
		}),
		'2026-03-01'
	);
	// Phase 6b: two spec groups, a board with two cards (one with a checklist item, part and
	// link), an installed and a shelved component, and an inspection with a failed item.
	addGroup(t.db, asset.id, 'Fluids');
	addGroup(t.db, asset.id, 'Torque');
	const fluids = listSpecs(t.db, asset.id)[0];
	addEntry(t.db, asset.id, fluids.id, { label: 'Oil', value: '5 qt', note: '' });
	addEntry(t.db, asset.id, fluids.id, { label: 'Coolant', value: '', note: '' });
	const entry = listSpecs(t.db, asset.id)[0].entries[0];
	projects.setupBoard(t.db, asset.id, owner.id);
	const [, inProgress] = projects.listColumns(t.db, asset.id);
	const card = projects.createCard(t.db, asset.id, 'USD', { title: 'Lift kit' });
	projects.createCard(t.db, asset.id, 'USD', { title: 'Paint' });
	projects.addChecklistItem(t.db, asset.id, card.id, 'Order parts');
	projects.addPart(t.db, asset.id, card.id, {
		name: 'Springs',
		partNumber: '',
		vendor: '',
		link: undefined,
		quantity: 1,
		costCents: 1000,
		status: 'to_buy'
	});
	projects.addLink(t.db, asset.id, card.id, { url: 'https://example.com', label: '' });
	const details = projects.cardDetails(t.db, asset.id, card.id)!;
	const component = (name: string) =>
		createComponent(
			t.db,
			asset.id,
			'USD',
			componentSchema.parse({ name, type: 'chain', brand: '', partNumber: '', notes: '' })
		);
	const installed = component('Chain A');
	installComponent(
		t.db,
		asset.id,
		installed.id,
		asset.id,
		{ date: '2026-02-01', logService: false },
		'USD'
	);
	const shelved = component('Chain B');
	const { inspection, resultIds } = saveInspection(
		t.db,
		asset.id,
		{ name: 'Pre-trip', date: '2026-02-04', notes: '' },
		[{ label: 'Wipers', result: 'fail', note: 'streaks' }]
	);
	if (options.emptyBoard) t.db.delete(boardColumns).where(eq(boardColumns.assetId, asset.id)).run();
	t.db.insert(assetShares).values({ assetId: asset.id, userId: viewer.id, role: 'viewer' }).run();

	const params = {
		id: asset.id,
		itemId: item.id,
		recordId: record.id,
		expenseId: expense.id,
		attachmentId: file.id,
		variant: 'original',
		entryId: fuel.id,
		ruleId: rule.id,
		cardId: card.id,
		componentId: shelved.id,
		inspectionId: inspection.id
	};
	// Plausible values for every field any action reads, so owner calls really succeed.
	const fields: Record<string, string> = {
		meterId: meter.id,
		readingId: reading.id,
		value: '1600',
		date: '2026-02-03',
		note: 'x',
		name: 'Renamed',
		unit: 'h',
		status: 'archived',
		confirm: 'Civic',
		x: '20',
		y: '30',
		type: 'car',
		make: 'Honda',
		model: 'Civic',
		year: '2015',
		vin: '',
		plate: '',
		purchaseDate: '',
		purchasePriceCents: '',
		notes: '',
		category: 'Fuel',
		amountCents: '25',
		vendor: 'Shell',
		tags: 'test',
		snoozeDays: '5',
		snoozeMeter: '',
		userId: stranger.id,
		role: 'editor',
		toUserId: stranger.id,
		attachmentId: file.id,
		target: 'off',
		performedBy: 'self',
		shopName: '',
		otherDescription: 'Wash',
		otherType: 'service',
		otherParts: '',
		cost: '5',
		meterInterval: '4000',
		timeInterval: '6',
		timeUnit: 'months',
		lastDone: 'unknown',
		partsSpec: '',
		odometer: '1700',
		volume: '10',
		volumeUnit: 'gal_us',
		totalCents: '30',
		fullTank: 'on',
		frequency: 'monthly',
		startDate: '2026-02-01',
		active: 'on',
		templateName: 'Mine',
		fuelEnabled: 'on',
		groupId: fluids.id,
		specEntryId: entry.id,
		direction: 'down',
		label: 'Oil capacity',
		pinned: 'on',
		columnId: inProgress.id,
		cardId: card.id,
		index: '',
		title: 'New card',
		itemId: details.checklist[0].id,
		done: 'on',
		text: 'Step',
		partId: details.parts[0].id,
		url: 'https://example.org',
		linkId: details.links[0].id,
		priority: 'high',
		description: 'Lift kit installed',
		parts: '',
		resultId: resultIds[0],
		targetAssetId: asset.id,
		items: 'Lights',
		brand: '',
		partNumber: ''
	};
	// Some forms need their own values where the shared ones above do not fit.
	const overrides: Record<string, Record<string, string>> = {
		'/assets/[id]/expenses/new action default': { type: '' },
		'/assets/[id]/expenses/[expenseId] action save': { type: '' },
		'/assets/[id]/schedule/new action default': { category: 'engine' },
		'/assets/[id]/schedule/[itemId] action save': { category: 'engine' },
		'/assets/[id]/schedule/starter action default': { keep_0: 'on', months_0: '6' },
		'/assets/[id]/settings action unshare': { userId: viewer.id },
		'/assets/[id]/expenses/recurring/new action default': { category: 'Insurance' },
		'/assets/[id]/projects/[cardId] action save': { type: 'repair' },
		'/assets/[id]/projects/[cardId] action partStatus': { status: 'ordered' },
		'/assets/[id]/projects/[cardId] action addPart': { status: 'to_buy' },
		'/assets/[id]/components action add': { type: 'chain' },
		'/assets/[id]/components/[componentId] action save': { type: 'chain' },
		'/assets/[id]/inspections/new action default': {
			name: 'Check',
			label_0: 'Lights',
			result_0: 'pass'
		},
		// The entry ID field is shared with the fuel page, whose entries are fill-ups.
		'/assets/[id]/specs action saveEntry': { entryId: entry.id },
		'/assets/[id]/specs action pin': { entryId: entry.id },
		'/assets/[id]/specs action moveEntry': { entryId: entry.id },
		'/assets/[id]/specs action deleteEntry': { entryId: entry.id }
	};
	return { t, owner, viewer, stranger, asset, params, fields, overrides };
}

/** Everything that could change: every table's rows, and every stored file. */
function snapshot(t: Awaited<ReturnType<typeof world>>['t']) {
	const tables = t.sqlite
		.prepare(
			`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'search_index%' AND name NOT IN ('sessions', '__drizzle_migrations')`
		)
		.all() as { name: string }[];
	const rows = Object.fromEntries(
		tables.map(({ name }) => [name, t.sqlite.prepare(`SELECT * FROM "${name}" ORDER BY 1`).all()])
	);
	const files = fs.existsSync(dataRoot)
		? (fs.readdirSync(dataRoot, { recursive: true }) as string[]).sort()
		: [];
	return JSON.stringify({ rows, files });
}

function routeIdOf(file: string): string {
	return file.replace('/src/routes', '').replace(/\/\+(page\.server|server)\.ts$/, '') || '/';
}

function event(
	route: string,
	user: { id: string } | null,
	params: Record<string, string>,
	fields: Record<string, string>,
	method = 'POST'
) {
	const form = new FormData();
	for (const [k, v] of Object.entries(fields)) form.append(k, v);
	form.append('done', params.itemId);
	form.append('files', new Blob([PDF], { type: 'application/pdf' }), 'b.pdf');
	form.append('photo', new Blob([PNG], { type: 'image/png' }), 'p.png');
	const url = new URL(`http://localhost${route}`);
	return {
		params,
		url,
		route: { id: route },
		request: new Request(url, method === 'GET' ? { method } : { method, body: form }),
		locals: { user, sessionToken: 'token', theme: 'auto' },
		cookies: {
			get: () => undefined,
			getAll: () => [],
			set: () => {},
			delete: () => {},
			serialize: () => ''
		},
		getClientAddress: () => '127.0.0.1',
		setHeaders: () => {},
		fetch
	};
}

type Call = { route: string; name: string; run: (ev: ReturnType<typeof event>) => unknown };

/** Every state-changing entry point the asset and file routes expose. */
function allCalls(): Call[] {
	const calls: Call[] = [];
	for (const [file, mod] of Object.entries(pageModules)) {
		const actions = (mod.actions ?? {}) as Record<string, (ev: unknown) => unknown>;
		for (const [name, fn] of Object.entries(actions))
			calls.push({ route: routeIdOf(file), name: `action ${name}`, run: fn });
	}
	for (const [file, mod] of Object.entries(endpointModules)) {
		for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
			const fn = mod[method] as ((ev: unknown) => unknown) | undefined;
			if (fn) calls.push({ route: routeIdOf(file), name: method, run: fn });
		}
	}
	return calls;
}

/** Runs a call; anything it throws (error(), redirect()) counts as "it stopped". */
async function attempt(
	call: Call,
	ev: ReturnType<typeof event>
): Promise<{ status?: number; threw: boolean }> {
	try {
		const result = (await call.run(ev)) as { status?: number } | undefined;
		return { status: result?.status, threw: false };
	} catch (e) {
		return { status: (e as { status?: number }).status, threw: true };
	}
}

const calls = allCalls();
// Hidden timers (reminder checks queued after a save) must not outlive their database.
const realSetTimeout = globalThis.setTimeout;

describe('route access', () => {
	it('finds the routes to test', () => {
		// If this drops, the glob patterns no longer match the route files.
		expect(calls.length).toBeGreaterThan(25);
	});

	// A viewer's own reminder choices for a shared asset are theirs to set; checked separately below.
	const viewerCalls = calls.filter((c) => c.route !== '/assets/[id]/notifications');

	it.each(viewerCalls.map((c) => [`${c.route} ${c.name}`, c] as const))(
		'%s: a viewer changes nothing',
		async (_label, call) => {
			const w = await world();
			const before = snapshot(w.t);
			const result = await attempt(
				call,
				event(call.route, toPublicUser(w.viewer), w.params, {
					...w.fields,
					...w.overrides[`${call.route} ${call.name}`]
				})
			);
			expect(snapshot(w.t)).toBe(before);
			// It must have refused, not quietly done nothing (except harmless reads).
			expect([403, 404]).toContain(result.status);
			w.t.cleanup();
		}
	);

	it.each(calls.map((c) => [`${c.route} ${c.name}`, c] as const))(
		'%s: a stranger gets 404',
		async (_label, call) => {
			const w = await world();
			const before = snapshot(w.t);
			const result = await attempt(
				call,
				event(call.route, toPublicUser(w.stranger), w.params, {
					...w.fields,
					...w.overrides[`${call.route} ${call.name}`]
				})
			);
			expect(snapshot(w.t)).toBe(before);
			expect(result.status).toBe(404);
			w.t.cleanup();
		}
	);

	it('a viewer saving reminder choices changes only their own reminder settings', async () => {
		const w = await world();
		const call = calls.find((c) => c.route === '/assets/[id]/notifications')!;
		const rowsExceptRoutes = () => {
			const parsed = JSON.parse(snapshot(w.t)) as { rows: Record<string, unknown[]> };
			delete parsed.rows.notification_routes;
			return JSON.stringify(parsed);
		};
		const before = rowsExceptRoutes();
		await attempt(
			call,
			event(call.route, toPublicUser(w.viewer), w.params, {
				...w.fields,
				...w.overrides[`${call.route} ${call.name}`]
			})
		);
		expect(rowsExceptRoutes()).toBe(before);
		const routes = w.t.sqlite.prepare('SELECT user_id FROM notification_routes').all() as {
			user_id: string;
		}[];
		expect(routes.map((r) => r.user_id)).toEqual([w.viewer.id]);
		w.t.cleanup();
	});

	// One fresh database per action, for every action in the app: about 2.5 s on a laptop and
	// over 5 s (Vitest's default limit) on GitHub's runners, so it gets a longer limit.
	it('the owner can change things through these same calls', { timeout: 60_000 }, async () => {
		globalThis.setTimeout = ((fn: () => void, ms?: number) =>
			realSetTimeout(() => {}, ms)) as typeof setTimeout;
		const changed: string[] = [];
		try {
			for (const call of calls) {
				const startsBoard = `${call.route} ${call.name}` === '/assets/[id]/projects action setup';
				const w = await world({ emptyBoard: startsBoard });
				const before = snapshot(w.t);
				await attempt(
					call,
					event(call.route, toPublicUser(w.owner), w.params, {
						...w.fields,
						...w.overrides[`${call.route} ${call.name}`]
					})
				);
				if (snapshot(w.t) !== before) changed.push(`${call.route} ${call.name}`);
				w.t.cleanup();
			}
		} finally {
			// Put the real timer back even if a call throws, so later tests are not affected.
			globalThis.setTimeout = realSetTimeout;
		}
		const unchanged = calls.map((c) => `${c.route} ${c.name}`).filter((c) => !changed.includes(c));
		if (unchanged.length > 0) console.log('Owner calls that changed nothing:', unchanged);
		// Every call changes something for the owner, so the viewer results above are meaningful.
		expect(unchanged).toEqual([]);
	});
});

describe('page loads', () => {
	const loads = Object.entries(pageModules)
		.filter(([, mod]) => typeof mod.load === 'function')
		.map(([file, mod]) => [routeIdOf(file), mod.load as (ev: unknown) => unknown] as const);

	it.each(loads)('%s: a stranger gets 404', async (route, load) => {
		const w = await world();
		const result = await attempt(
			{ route, name: 'load', run: load },
			event(route, toPublicUser(w.stranger), w.params, w.fields, 'GET')
		);
		expect(result.status).toBe(404);
		w.t.cleanup();
	});
});
