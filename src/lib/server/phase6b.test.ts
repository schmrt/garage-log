// Tests for Phase 6b: specs sheet, projects board, components (including schedule items
// measured on a component's own use), inspections, and the safe Markdown renderer.

import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderMarkdown } from '../markdown.ts';
import { createAsset } from './assets.ts';
import { addAttachments, listForServiceRecord } from './attachments.ts';
import {
	componentDetails,
	componentSchema,
	componentUseAt,
	createComponent,
	installComponent,
	removeComponent
} from './components.ts';
import { expenses, inspectionResults, serviceLineItems } from './db/schema.ts';
import { cardForFailedItem, readAnswers, saveInspection, templatesFor } from './inspections.ts';
import { addReading, listMeters } from './meters.ts';
import { moveInList, placeInList } from './ordering.ts';
import {
	board,
	cardDetails,
	createCard,
	deleteColumn,
	defaultColumnSet,
	finishCard,
	finishDefaults,
	listColumns,
	moveCard,
	nudgeCard,
	addPart,
	saveColumnsAsDefault,
	addColumn,
	setupBoard
} from './projects.ts';
import { createScheduleItem, listScheduleWithDue, scheduleItemSchema } from './schedule.ts';
import { search } from './search.ts';
import {
	addEntry,
	addGroup,
	addStarterSpecs,
	listSpecs,
	moveEntry,
	pinnedSpecs,
	setItemSpecs,
	setPinned,
	specsForItems
} from './specs.ts';
import { insertUser, makeTestDb, type TestDb } from './test-helpers.ts';

let t: TestDb;
beforeEach(() => {
	t = makeTestDb();
});
afterEach(() => t.cleanup());

let n = 0;
function bike(name = 'Stumpy') {
	const owner = insertUser(t, `u${++n}`);
	const asset = createAsset(
		t.db,
		owner.id,
		{ type: 'bicycle', name, meterUnit: 'mi', meterValue: 1000 },
		'2026-01-01'
	);
	return { owner, asset, meter: listMeters(t.db, asset.id)[0] };
}

it('moves items in hand-ordered lists', () => {
	expect(moveInList(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
	expect(moveInList(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
	expect(placeInList(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a']);
	expect(placeInList(['a', 'b'], 'x', 99)).toEqual(['a', 'b', 'x']);
});

describe('specs', () => {
	it('adds starter groups with blank values, once', () => {
		const { asset } = bike();
		expect(addStarterSpecs(t.db, asset.id, 'bicycle')).toBeGreaterThan(5);
		const groups = listSpecs(t.db, asset.id);
		expect(groups[0].name).toBe('Bike setup');
		expect(groups.flatMap((g) => g.entries).every((e) => e.value === '')).toBe(true);
		expect(() => addStarterSpecs(t.db, asset.id, 'bicycle')).toThrow('already');
	});

	it('pins, reorders, and links entries to schedule items on the same asset only', () => {
		const { asset, meter } = bike();
		const other = bike('Other');
		addGroup(t.db, asset.id, 'Fluids');
		const g = listSpecs(t.db, asset.id)[0];
		addEntry(t.db, asset.id, g.id, { label: 'Fork oil', value: '15 ml 5wt', note: '' });
		addEntry(t.db, asset.id, g.id, { label: 'Brake fluid', value: 'Mineral', note: '' });
		const [fork, brake] = listSpecs(t.db, asset.id)[0].entries;
		moveEntry(t.db, asset.id, brake.id, -1);
		expect(listSpecs(t.db, asset.id)[0].entries.map((e) => e.label)).toEqual([
			'Brake fluid',
			'Fork oil'
		]);
		setPinned(t.db, asset.id, fork.id, true);
		expect(pinnedSpecs(t.db, asset.id).map((e) => e.label)).toEqual(['Fork oil']);
		// Another asset's owner cannot reach this entry through their own asset.
		expect(() => setPinned(t.db, other.asset.id, fork.id, false)).toThrow('no longer exists');

		const item = createScheduleItem(
			t.db,
			asset.id,
			scheduleItemSchema.parse({
				name: 'Fork service',
				category: 'suspension',
				meterId: meter.id,
				meterInterval: '500',
				notes: '',
				partsSpec: ''
			}),
			'2026-01-01'
		);
		setItemSpecs(t.db, asset.id, item.id, [fork.id, 'not-an-entry']);
		expect(
			specsForItems(t.db, [item.id])
				.get(item.id)
				?.map((e) => e.value)
		).toEqual(['15 ml 5wt']);
	});
});

describe('projects board', () => {
	function setup() {
		const b = bike();
		setupBoard(t.db, b.asset.id, b.owner.id);
		return { ...b, columns: listColumns(t.db, b.asset.id) };
	}

	it('starts with To-Do, In progress and Done, or the user’s saved set', () => {
		const { owner, asset, columns } = setup();
		expect(columns.map((c) => [c.name, c.isDone])).toEqual([
			['To-Do', false],
			['In progress', false],
			['Done', true]
		]);
		addColumn(t.db, asset.id, 'Waiting for parts');
		expect(listColumns(t.db, asset.id).map((c) => c.name)).toEqual([
			'To-Do',
			'In progress',
			'Waiting for parts',
			'Done'
		]);
		saveColumnsAsDefault(t.db, owner.id, asset.id);
		expect(defaultColumnSet(t.db, owner.id)).toEqual({
			names: ['To-Do', 'In progress', 'Waiting for parts', 'Done'],
			done: 3
		});
	});

	it('moving into the done column marks a card done; moving out reopens it', () => {
		const { asset, columns } = setup();
		const card = createCard(t.db, asset.id, 'USD', { title: 'Dropper post' });
		const other = createCard(t.db, asset.id, 'USD', { title: 'Tubeless' });
		nudgeCard(t.db, asset.id, other.id, -1);
		expect(board(t.db, asset.id, '2026-03-01')[0].cards.map((c) => c.title)).toEqual([
			'Tubeless',
			'Dropper post'
		]);
		expect(moveCard(t.db, asset.id, card.id, columns[2].id).becameDone).toBe(true);
		expect(cardDetails(t.db, asset.id, card.id)?.card.doneAt).not.toBeNull();
		moveCard(t.db, asset.id, card.id, columns[1].id, 0);
		expect(cardDetails(t.db, asset.id, card.id)?.card.doneAt).toBeNull();
		// A column with cards, or the done column, cannot be deleted.
		expect(() => deleteColumn(t.db, asset.id, columns[1].id)).toThrow('Move the 1 card');
		expect(() => deleteColumn(t.db, asset.id, columns[2].id)).toThrow('done column');
	});

	it('folds done cards away after 30 days, and keeps them searchable', () => {
		const { owner, asset, columns } = setup();
		const card = createCard(t.db, asset.id, 'USD', { title: 'Paint the frame' });
		moveCard(t.db, asset.id, card.id, columns[2].id, undefined, '2026-01-01T12:00:00.000Z');
		expect(board(t.db, asset.id, '2026-01-20')[2].cards[0].collapsed).toBe(false);
		expect(board(t.db, asset.id, '2026-03-01')[2].cards[0].collapsed).toBe(true);
		expect(search(t.db, owner.id, 'frame').map((h) => h.kind)).toContain('card');
	});

	it('finishing a card logs a service with its cost and copies its files', async () => {
		const { asset, columns } = setup();
		const card = createCard(t.db, asset.id, 'USD', { title: 'New brakes', type: 'upgrade' });
		addPart(t.db, asset.id, card.id, {
			name: 'Pads',
			partNumber: 'B01S',
			vendor: '',
			link: undefined,
			quantity: 2,
			costCents: 1500,
			status: 'on_hand'
		});
		await addAttachments(t.db, t.dir, { assetId: asset.id, projectCardId: card.id }, [
			{ name: 'receipt.pdf', bytes: Buffer.from('%PDF-1.4\n%%EOF') }
		]);
		moveCard(t.db, asset.id, card.id, columns[2].id);
		const defaults = finishDefaults(t.db, asset.id, card.id, '2026-03-01');
		expect(defaults).toMatchObject({
			description: 'New brakes',
			parts: '2 × Pads (B01S)',
			costCents: 3000
		});
		const recordId = finishCard(t.db, t.dir, asset.id, card.id, 'USD', {
			date: '2026-03-01',
			meterValue: 1200,
			description: defaults.description,
			parts: defaults.parts,
			cost: 3000
		});
		expect(
			t.db.select().from(expenses).where(eq(expenses.serviceRecordId, recordId)).get()
		).toMatchObject({
			amountCents: 3000,
			type: 'upgrade'
		});
		expect(listForServiceRecord(t.db, recordId)).toHaveLength(1);
		// The card keeps its own copy.
		expect(cardDetails(t.db, asset.id, card.id)?.files).toHaveLength(1);
		expect(() =>
			finishCard(t.db, t.dir, asset.id, card.id, 'USD', {
				date: '2026-03-01',
				description: 'x',
				parts: ''
			})
		).toThrow('already has');
	});
});

describe('components', () => {
	const chain = (assetId: string) =>
		createComponent(
			t.db,
			assetId,
			'USD',
			componentSchema.parse({
				name: 'Chain',
				type: 'chain',
				brand: '',
				partNumber: '',
				costCents: '40',
				notes: ''
			})
		);

	it('counts use only while installed, across two bikes, in each meter’s unit', () => {
		const a = bike('A');
		const b = createAsset(
			t.db,
			a.owner.id,
			{ type: 'bicycle', name: 'B', meterUnit: 'mi', meterValue: 5000 },
			'2026-01-01'
		);
		const bMeter = listMeters(t.db, b.id)[0];
		const c = chain(a.asset.id);
		installComponent(
			t.db,
			a.asset.id,
			c.id,
			a.asset.id,
			{ date: '2026-01-01', logService: false },
			'USD'
		);
		addReading(t.db, a.meter.id, { date: '2026-02-01', value: 1300 });
		removeComponent(t.db, a.asset.id, c.id, { date: '2026-02-01', logService: true }, false, 'USD');
		addReading(t.db, a.meter.id, { date: '2026-03-01', value: 1900 }); // ridden without the chain
		installComponent(
			t.db,
			a.asset.id,
			c.id,
			b.id,
			{ date: '2026-03-01', logService: false },
			'USD'
		);
		addReading(t.db, bMeter.id, { date: '2026-04-01', value: 5200 });
		expect(componentUseAt(t.db, c.id, 'mi', '2026-04-01')).toBe(300 + 200);
		expect(componentUseAt(t.db, c.id, 'mi', '2026-02-15')).toBe(300);
		const details = componentDetails(t.db, b.id, c.id, '2026-04-01')!;
		expect(details.use).toEqual({ mi: 500 });
		expect(details.costPer[0].cents).toBeCloseTo(4000 / 500);
		// The removal was logged as a service line linked to the component.
		const line = t.db
			.select()
			.from(serviceLineItems)
			.where(eq(serviceLineItems.componentId, c.id))
			.get();
		expect(line).toMatchObject({ componentAction: 'remove', description: 'Removed Chain' });
		removeComponent(t.db, b.id, c.id, { date: '2026-04-01', logService: false }, true, 'USD');
		expect(() =>
			installComponent(t.db, b.id, c.id, b.id, { date: '2026-04-02', logService: false }, 'USD')
		).toThrow('Retired');
	});

	it('a schedule item can be due on the component’s own use', () => {
		const { asset, meter } = bike();
		const c = chain(asset.id);
		installComponent(
			t.db,
			asset.id,
			c.id,
			asset.id,
			{ date: '2026-01-01', logService: false },
			'USD'
		);
		const item = createScheduleItem(
			t.db,
			asset.id,
			scheduleItemSchema.parse({
				name: 'Replace chain',
				category: 'drivetrain',
				meterId: meter.id,
				componentId: c.id,
				meterInterval: '1500',
				notes: '',
				partsSpec: ''
			}),
			'2026-01-01'
		);
		expect(item.baselineMeter).toBe(0);
		addReading(t.db, meter.id, { date: '2026-03-01', value: 2450 });
		const due = listScheduleWithDue(t.db, asset.id, '2026-03-01').find(
			(x) => x.item.id === item.id
		)!.due;
		// 1,450 mi on this chain: 50 left, inside the reminder lead.
		expect(due.meter?.remaining).toBe(50);
		expect(due.state).toBe('due_soon');
		// Off the bike it stops counting, even though the bike keeps being ridden.
		removeComponent(t.db, asset.id, c.id, { date: '2026-03-01', logService: false }, false, 'USD');
		addReading(t.db, meter.id, { date: '2026-04-01', value: 4000 });
		const later = listScheduleWithDue(t.db, asset.id, '2026-04-01').find(
			(x) => x.item.id === item.id
		)!.due;
		expect(later.meter?.remaining).toBe(50);
	});
});

describe('inspections', () => {
	it('offers built-in checklists, saves answers, and turns a failure into one card', () => {
		const { owner, asset } = bike();
		const [preRide] = templatesFor(t.db, owner.id, 'bicycle');
		expect(preRide).toMatchObject({ id: 'builtin:0', name: 'Pre-ride check', builtIn: true });
		const form = new FormData();
		form.set('label_0', 'Tire pressure');
		form.set('result_0', 'pass');
		form.set('label_1', 'Brakes bite and pads');
		form.set('result_1', 'fail');
		form.set('note_1', 'Rear pads thin');
		const { inspection, resultIds } = saveInspection(
			t.db,
			asset.id,
			{ name: 'Pre-ride check', date: '2026-03-01', notes: '' },
			readAnswers(form)
		);
		expect(() =>
			cardForFailedItem(t.db, asset.id, owner.id, 'USD', inspection.id, resultIds[0])
		).toThrow('Only failed');
		const cardId = cardForFailedItem(t.db, asset.id, owner.id, 'USD', inspection.id, resultIds[1]);
		// The board was set up on the way, and the card says what failed.
		expect(cardDetails(t.db, asset.id, cardId)?.card).toMatchObject({
			title: 'Fix: Brakes bite and pads',
			type: 'repair'
		});
		expect(
			t.db.select().from(inspectionResults).where(eq(inspectionResults.id, resultIds[1])).get()
				?.projectCardId
		).toBe(cardId);
		expect(() =>
			cardForFailedItem(t.db, asset.id, owner.id, 'USD', inspection.id, resultIds[1])
		).toThrow('already');
	});

	it('requires an answer for every item', () => {
		const form = new FormData();
		form.set('label_0', 'Lights');
		expect(() => readAnswers(form)).toThrow('Answer "Lights"');
	});
});

describe('markdown', () => {
	it('formats notes and never lets markup through', () => {
		expect(renderMarkdown('# Plan\n**Order** the *kit*\n\n- one\n- two')).toBe(
			'<h3>Plan</h3>\n<p><strong>Order</strong> the <em>kit</em></p>\n<ul><li>one</li><li>two</li></ul>'
		);
		expect(renderMarkdown('<script>alert(1)</script>')).toBe(
			'<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>'
		);
		expect(renderMarkdown('[x](javascript:alert(1))')).not.toContain('<a');
		expect(renderMarkdown('[shop](https://example.com/a?b=1&c="2")')).toBe(
			'<p><a href="https://example.com/a?b=1&amp;c=&quot;2&quot;" target="_blank" rel="noopener noreferrer">shop</a></p>'
		);
	});
});
