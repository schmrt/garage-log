// Database tables, written as TypeScript. `npm run db:generate` turns changes here
// into a new SQL migration file in /drizzle, which runs automatically at startup.

import { sql } from 'drizzle-orm';
import { check, index, integer, real, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';
import { ASSET_STATUSES, ASSET_TYPES, METER_UNITS } from '../../asset-types.ts';
import {
	SCHEDULE_CATEGORIES,
	SCHEDULE_EVENT_KINDS,
	SERVICE_TYPES,
	TIME_UNITS
} from '../../schedule-types.ts';
import { newId, nowUtc } from '../ids.ts';

// Every table gets these three columns (see Rules in docs/REQUIREMENTS.md).
// The functions fill in values when a row is inserted or updated through Drizzle,
// so callers never have to remember to set them.
function standardColumns() {
	return {
		id: text('id').primaryKey().$defaultFn(newId),
		createdAt: text('created_at').notNull().$defaultFn(nowUtc),
		updatedAt: text('updated_at').notNull().$defaultFn(nowUtc).$onUpdateFn(nowUtc)
	};
}

/**
 * Instance-wide key/value settings, e.g. when the instance was first started.
 * Later phases store admin settings here too. Values are text; callers convert.
 */
export const appSettings = sqliteTable('app_settings', {
	...standardColumns(),
	key: text('key').notNull().unique(),
	value: text('value').notNull()
});

// ---------------------------------------------------------------- Accounts

export const users = sqliteTable('users', {
	...standardColumns(),
	/** Always stored lower-case so "Ryan" and "ryan" are the same login. */
	username: text('username').notNull().unique(),
	displayName: text('display_name').notNull(),
	/** Argon2id hash in the standard "$argon2id$v=19$..." text form. Never the password itself. */
	passwordHash: text('password_hash').notNull(),
	role: text('role', { enum: ['admin', 'user'] })
		.notNull()
		.default('user'),
	/** Set when the admin disables the account; disabled users cannot log in. */
	disabledAt: text('disabled_at'),

	// Preferences. Defaults follow the "Default units and currency" open question.
	prefDistanceUnit: text('pref_distance_unit', { enum: ['mi', 'km'] })
		.notNull()
		.default('mi'),
	prefVolumeUnit: text('pref_volume_unit', { enum: ['gal_us', 'gal_uk', 'l'] })
		.notNull()
		.default('gal_us'),
	prefCurrency: text('pref_currency').notNull().default('USD'),
	prefDateFormat: text('pref_date_format', { enum: ['auto', 'iso', 'mdy', 'dmy'] })
		.notNull()
		.default('auto'),
	prefTheme: text('pref_theme', { enum: ['auto', 'light', 'dark'] })
		.notNull()
		.default('auto')
});

/** One row per logged-in browser. The cookie holds a random token; we store only its hash. */
export const sessions = sqliteTable(
	'sessions',
	{
		...standardColumns(),
		tokenHash: text('token_hash').notNull().unique(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		expiresAt: text('expires_at').notNull()
	},
	(t) => [index('sessions_user_idx').on(t.userId)]
);

/** Single-use sign-up links created by the admin. */
export const invites = sqliteTable('invites', {
	...standardColumns(),
	tokenHash: text('token_hash').notNull().unique(),
	createdBy: text('created_by')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	/** Optional reminder of who the link is for, shown in the admin list. */
	note: text('note').notNull().default(''),
	expiresAt: text('expires_at').notNull(),
	usedAt: text('used_at'),
	usedBy: text('used_by').references(() => users.id, { onDelete: 'set null' })
});

// ---------------------------------------------------------------- Assets

export const assets = sqliteTable(
	'assets',
	{
		...standardColumns(),
		ownerId: text('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'restrict' }),
		type: text('type', { enum: ASSET_TYPES }).notNull(),
		name: text('name').notNull(),
		make: text('make').notNull().default(''),
		model: text('model').notNull().default(''),
		year: integer('year'),
		vin: text('vin').notNull().default(''),
		plate: text('plate').notNull().default(''),
		/** Plain calendar date, "YYYY-MM-DD". */
		purchaseDate: text('purchase_date'),
		/** Money is stored as whole cents (or the currency's smallest unit) to avoid rounding. */
		purchasePriceCents: integer('purchase_price_cents'),
		notes: text('notes').notNull().default(''),
		status: text('status', { enum: ASSET_STATUSES }).notNull().default('active'),
		/** ID of the current hero photo's files on disk; null shows the built-in art. */
		heroImage: text('hero_image'),
		/** Focal point as percentages (0–100) from the left and top; keeps the subject in frame. */
		heroFocusX: real('hero_focus_x').notNull().default(50),
		heroFocusY: real('hero_focus_y').notNull().default(50),
		/** Shows the Fuel tab. Off by default: bikes and mowers have no use for it. */
		fuelEnabled: integer('fuel_enabled', { mode: 'boolean' }).notNull().default(false)
	},
	(t) => [index('assets_owner_idx').on(t.ownerId)]
);

/** Gives a non-owner access to an asset. The sharing screens arrive in Phase 5. */
export const assetShares = sqliteTable(
	'asset_shares',
	{
		...standardColumns(),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		role: text('role', { enum: ['viewer', 'editor'] }).notNull()
	},
	(t) => [unique('asset_shares_asset_user').on(t.assetId, t.userId)]
);

/** Each user's own order of cards on the garage screen. */
export const garagePositions = sqliteTable(
	'garage_positions',
	{
		...standardColumns(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		position: integer('position').notNull()
	},
	(t) => [unique('garage_positions_user_asset').on(t.userId, t.assetId)]
);

// ---------------------------------------------------------------- Meters

export const READING_SOURCES = ['manual', 'service', 'fuel', 'integration', 'api'] as const;

/** A running counter on an asset: odometer miles, engine hours, ride hours. */
export const meters = sqliteTable(
	'meters',
	{
		...standardColumns(),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		/** Stored values are in this unit and are never converted. */
		unit: text('unit', { enum: METER_UNITS }).notNull(),
		isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(false)
	},
	(t) => [index('meters_asset_idx').on(t.assetId)]
);

export const meterReadings = sqliteTable(
	'meter_readings',
	{
		...standardColumns(),
		meterId: text('meter_id')
			.notNull()
			.references(() => meters.id, { onDelete: 'cascade' }),
		/** Plain calendar date, "YYYY-MM-DD". */
		date: text('date').notNull(),
		value: real('value').notNull(),
		source: text('source', { enum: READING_SOURCES }).notNull().default('manual'),
		note: text('note').notNull().default(''),
		/** Set when the reading was entered on a service record; deleted along with it. */
		serviceRecordId: text('service_record_id').references(() => serviceRecords.id, {
			onDelete: 'cascade'
		}),
		/** Set when the reading came from a fill-up; deleted along with it. */
		fuelEntryId: text('fuel_entry_id').references(() => fuelEntries.id, { onDelete: 'cascade' }),
		importBatchId: text('import_batch_id')
	},
	(t) => [
		index('meter_readings_meter_date_idx').on(t.meterId, t.date),
		check('meter_readings_value_not_negative', sql`${t.value} >= 0`)
	]
);

// ---------------------------------------------------------------- Maintenance

/**
 * One recurring or one-off maintenance task, due by meter, by time, or both
 * (whichever comes first). When it was last done is worked out from the baseline
 * below plus the service history and skips, never stored, so editing history
 * always recalculates the schedule.
 */
export const scheduleItems = sqliteTable(
	'schedule_items',
	{
		...standardColumns(),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		category: text('category', { enum: SCHEDULE_CATEGORIES }).notNull().default('other'),
		/** Which meter the distance/hours interval is measured on. Null for time-only items. */
		meterId: text('meter_id').references(() => meters.id, { onDelete: 'set null' }),
		/** Recurring: every N units of the meter (in the meter's own unit). */
		meterInterval: real('meter_interval'),
		/** Recurring: every N days or months. */
		timeInterval: integer('time_interval'),
		timeUnit: text('time_unit', { enum: TIME_UNITS }).notNull().default('months'),
		/** One-off items have a single due point and do not repeat. */
		oneOff: integer('one_off', { mode: 'boolean' }).notNull().default(false),
		dueDate: text('due_date'),
		dueMeter: real('due_meter'),
		/** Reminder lead overrides; null means the default (10% of the interval, capped). */
		leadMeter: real('lead_meter'),
		leadDays: integer('lead_days'),
		/** When counting starts: the "last done" the user entered, or the day the item was created. */
		baselineDate: text('baseline_date').notNull(),
		baselineMeter: real('baseline_meter'),
		notes: text('notes').notNull().default(''),
		/** Pre-fills the service record, e.g. "5.7 qt 0W-20, filter 04152-YZZA1". */
		partsSpec: text('parts_spec').notNull().default(''),
		active: integer('active', { mode: 'boolean' }).notNull().default(true),
		/** Still shown as due, but never sends reminders. */
		muted: integer('muted', { mode: 'boolean' }).notNull().default(false),
		/**
		 * Measured on a component's own use instead of the asset's meter ("chain every 1,500 mi
		 * on this chain"). The meter above still says which unit (distance or hours).
		 */
		componentId: text('component_id').references(() => components.id, { onDelete: 'set null' })
	},
	(t) => [index('schedule_items_asset_idx').on(t.assetId)]
);

/** Skips and snoozes. A skip restarts the interval without a service; a snooze delays one occurrence. */
export const scheduleEvents = sqliteTable(
	'schedule_events',
	{
		...standardColumns(),
		scheduleItemId: text('schedule_item_id')
			.notNull()
			.references(() => scheduleItems.id, { onDelete: 'cascade' }),
		kind: text('kind', { enum: SCHEDULE_EVENT_KINDS }).notNull(),
		date: text('date').notNull(),
		/** Meter value on that day (for skips, the new starting point). */
		meterValue: real('meter_value'),
		snoozeDays: integer('snooze_days'),
		snoozeMeter: real('snooze_meter')
	},
	(t) => [index('schedule_events_item_idx').on(t.scheduleItemId)]
);

/** One maintenance visit or session. Its cost becomes an expense in Phase 3. */
export const serviceRecords = sqliteTable(
	'service_records',
	{
		...standardColumns(),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		/** Plain calendar date, "YYYY-MM-DD"; may be back-dated. */
		date: text('date').notNull(),
		performedBy: text('performed_by', { enum: ['self', 'shop'] })
			.notNull()
			.default('self'),
		shopName: text('shop_name').notNull().default(''),
		notes: text('notes').notNull().default(''),
		/** Space-separated lower-case tags, e.g. "winter diy". See src/lib/tags.ts. */
		tags: text('tags').notNull().default(''),
		/** Set when the record came from a spreadsheet import, so that import can be undone. */
		importBatchId: text('import_batch_id')
	},
	(t) => [index('service_records_asset_date_idx').on(t.assetId, t.date)]
);

/** One task done during a service: completes a schedule item, or is free text (unplanned work). */
export const serviceLineItems = sqliteTable(
	'service_line_items',
	{
		...standardColumns(),
		serviceRecordId: text('service_record_id')
			.notNull()
			.references(() => serviceRecords.id, { onDelete: 'cascade' }),
		scheduleItemId: text('schedule_item_id').references(() => scheduleItems.id, {
			onDelete: 'set null'
		}),
		description: text('description').notNull(),
		type: text('type', { enum: SERVICE_TYPES }).notNull().default('service'),
		parts: text('parts').notNull().default(''),
		position: integer('position').notNull().default(0),
		/** Set when this line installed, removed or retired a component. */
		componentId: text('component_id').references(() => components.id, { onDelete: 'set null' }),
		componentAction: text('component_action', { enum: ['install', 'remove', 'retire'] })
	},
	(t) => [
		index('service_line_items_record_idx').on(t.serviceRecordId),
		index('service_line_items_schedule_idx').on(t.scheduleItemId)
	]
);

// ---------------------------------------------------------------- Money and files

/** Money spent on an asset. A service's cost lives here once, linked to the record. */
export const expenses = sqliteTable(
	'expenses',
	{
		...standardColumns(),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		/** Plain calendar date, "YYYY-MM-DD". */
		date: text('date').notNull(),
		/** A built-in category name or one the user added. */
		category: text('category').notNull(),
		/** Whole cents (or the currency's smallest unit). */
		amountCents: integer('amount_cents').notNull(),
		/** ISO code, from the user's preference when entered. Never converted. */
		currency: text('currency').notNull(),
		vendor: text('vendor').notNull().default(''),
		note: text('note').notNull().default(''),
		/** Service, repair or upgrade, so reports can separate upkeep from the rest. Null for e.g. insurance. */
		type: text('type', { enum: SERVICE_TYPES }),
		/** Set when this is a service record's cost; deleted with the record. */
		serviceRecordId: text('service_record_id').references(() => serviceRecords.id, {
			onDelete: 'cascade'
		}),
		tags: text('tags').notNull().default(''),
		importBatchId: text('import_batch_id'),
		/** Set when this is a fill-up's cost; deleted with the fill-up. */
		fuelEntryId: text('fuel_entry_id').references(() => fuelEntries.id, { onDelete: 'cascade' }),
		/** Set when a recurring rule created this entry. Deleting the rule keeps past entries. */
		expenseRuleId: text('expense_rule_id').references(() => expenseRules.id, {
			onDelete: 'set null'
		})
	},
	(t) => [
		index('expenses_asset_date_idx').on(t.assetId, t.date),
		unique('expenses_service_record_unique').on(t.serviceRecordId),
		unique('expenses_fuel_entry_unique').on(t.fuelEntryId),
		check('expenses_amount_not_negative', sql`${t.amountCents} >= 0`)
	]
);

/** Categories a user added on top of the built-in ones. */
export const expenseCategories = sqliteTable(
	'expense_categories',
	{
		...standardColumns(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		name: text('name').notNull()
	},
	(t) => [unique('expense_categories_user_name').on(t.userId, t.name)]
);

/**
 * A stored file: a receipt, photo or manual. Always belongs to an asset (for access checks)
 * and optionally to one service record or expense. Deleted with whatever it belongs to.
 */
export const attachments = sqliteTable(
	'attachments',
	{
		...standardColumns(),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		serviceRecordId: text('service_record_id').references(() => serviceRecords.id, {
			onDelete: 'cascade'
		}),
		expenseId: text('expense_id').references(() => expenses.id, { onDelete: 'cascade' }),
		/** Set for a file on a project card. */
		projectCardId: text('project_card_id').references(() => projectCards.id, {
			onDelete: 'cascade'
		}),
		/** Set for a photo on one inspection answer. */
		inspectionResultId: text('inspection_result_id').references(() => inspectionResults.id, {
			onDelete: 'cascade'
		}),
		/** The name it was uploaded with (HEIC photos get ".jpg"), shown to the user. */
		fileName: text('file_name').notNull(),
		/** image/jpeg, image/png, image/webp or application/pdf. */
		mimeType: text('mime_type').notNull(),
		sizeBytes: integer('size_bytes').notNull(),
		/** Images get a small thumbnail stored next to them. */
		hasThumbnail: integer('has_thumbnail', { mode: 'boolean' }).notNull().default(false),
		tags: text('tags').notNull().default('')
	},
	(t) => [
		index('attachments_asset_idx').on(t.assetId),
		index('attachments_service_idx').on(t.serviceRecordId),
		index('attachments_expense_idx').on(t.expenseId)
	]
);

// ---------------------------------------------------------------- Notifications

/** Where a user's reminders go. Only Discord for now; `config` holds the type's settings as JSON. */
export const notificationChannels = sqliteTable(
	'notification_channels',
	{
		...standardColumns(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		type: text('type', { enum: ['discord', 'webhook'] }).notNull(),
		name: text('name').notNull(),
		/** JSON: {"url": "..."} for both Discord and generic webhooks. A secret: never logged, left out of exports by default. */
		config: text('config').notNull(),
		/** Owned assets with no route of their own use this channel. */
		isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false)
	},
	(t) => [index('notification_channels_user_idx').on(t.userId)]
);

/**
 * One user's reminder choices for one asset: which channel (or none) and which triggers.
 * No row means: owned assets go to the default channel with default triggers; shared ones get nothing.
 */
export const notificationRoutes = sqliteTable(
	'notification_routes',
	{
		...standardColumns(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		/** Null means "use my default channel"; see `enabled` to switch reminders off. */
		channelId: text('channel_id').references(() => notificationChannels.id, {
			onDelete: 'set null'
		}),
		enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
		dueSoon: integer('due_soon', { mode: 'boolean' }).notNull().default(true),
		overdue: integer('overdue', { mode: 'boolean' }).notNull().default(true),
		overdueRepeat: integer('overdue_repeat', { mode: 'boolean' }).notNull().default(true),
		staleMeter: integer('stale_meter', { mode: 'boolean' }).notNull().default(true),
		weeklyDigest: integer('weekly_digest', { mode: 'boolean' }).notNull().default(false)
	},
	(t) => [unique('notification_routes_user_asset').on(t.userId, t.assetId)]
);

/**
 * Every message sent or attempted. `dedupeKey` names the event (item, state, occurrence), and
 * the unique index makes it impossible to send the same reminder twice to one channel.
 */
export const notificationLog = sqliteTable(
	'notification_log',
	{
		...standardColumns(),
		channelId: text('channel_id')
			.notNull()
			.references(() => notificationChannels.id, { onDelete: 'cascade' }),
		assetId: text('asset_id').references(() => assets.id, { onDelete: 'cascade' }),
		scheduleItemId: text('schedule_item_id').references(() => scheduleItems.id, {
			onDelete: 'cascade'
		}),
		dedupeKey: text('dedupe_key').notNull(),
		kind: text('kind', {
			enum: ['due_soon', 'overdue', 'overdue_repeat', 'stale_meter', 'digest', 'test']
		}).notNull(),
		/** One line saying what the reminder was about (no URLs or secrets). */
		summary: text('summary').notNull(),
		status: text('status', { enum: ['pending', 'sent', 'failed'] }).notNull(),
		error: text('error'),
		attempts: integer('attempts').notNull().default(0),
		/** Calendar day the reminder was for, "YYYY-MM-DD"; used to space out overdue repeats. */
		day: text('day').notNull()
	},
	(t) => [
		unique('notification_log_channel_key').on(t.channelId, t.dedupeKey),
		index('notification_log_created_idx').on(t.createdAt)
	]
);

// ---------------------------------------------------------------- Spreadsheet imports

/** One spreadsheet import. Records it created carry its ID, so the whole import can be undone. */
export const spreadsheetImports = sqliteTable('spreadsheet_imports', {
	...standardColumns(),
	userId: text('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	fileName: text('file_name').notNull(),
	kind: text('kind', { enum: ['service', 'expense', 'reading', 'fuel'] }).notNull(),
	rowCount: integer('row_count').notNull(),
	/** Set when undone; the row stays as a record of what happened. */
	undoneAt: text('undone_at')
});

// ---------------------------------------------------------------- Fuel

export const VOLUME_UNITS = ['gal_us', 'gal_uk', 'l'] as const;

/**
 * One fill-up or charge. Saving one also adds a meter reading and a fuel expense, both linked
 * back here, so the odometer and the cost are each stored once.
 */
export const fuelEntries = sqliteTable(
	'fuel_entries',
	{
		...standardColumns(),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		/** The meter the odometer value belongs to (normally the primary one). */
		meterId: text('meter_id')
			.notNull()
			.references(() => meters.id, { onDelete: 'cascade' }),
		/** Plain calendar date, "YYYY-MM-DD". */
		date: text('date').notNull(),
		odometer: real('odometer').notNull(),
		volume: real('volume').notNull(),
		/** Kept with each entry, so changing your preference never changes old fill-ups. */
		volumeUnit: text('volume_unit', { enum: VOLUME_UNITS }).notNull(),
		/** A partial fill cannot give an economy figure on its own; it adds to the next full one. */
		fullTank: integer('full_tank', { mode: 'boolean' }).notNull().default(true),
		/** Set when the previous fill-up was not logged, so no economy is worked out across the gap. */
		missedPrevious: integer('missed_previous', { mode: 'boolean' }).notNull().default(false),
		vendor: text('vendor').notNull().default(''),
		note: text('note').notNull().default(''),
		importBatchId: text('import_batch_id')
	},
	(t) => [
		index('fuel_entries_asset_date_idx').on(t.assetId, t.date),
		check('fuel_entries_volume_positive', sql`${t.volume} > 0`)
	]
);

// ---------------------------------------------------------------- Recurring expenses

export const RULE_FREQUENCIES = ['weekly', 'monthly', 'quarterly', 'yearly'] as const;

/**
 * A repeating expense such as monthly insurance. The daily job creates an ordinary expense
 * for each due date up to today. `generatedThrough` remembers the last date created, so an
 * entry the user deletes is not created again.
 */
export const expenseRules = sqliteTable(
	'expense_rules',
	{
		...standardColumns(),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		category: text('category').notNull(),
		amountCents: integer('amount_cents').notNull(),
		currency: text('currency').notNull(),
		vendor: text('vendor').notNull().default(''),
		note: text('note').notNull().default(''),
		frequency: text('frequency', { enum: RULE_FREQUENCIES }).notNull(),
		/** First due date, "YYYY-MM-DD". Later dates keep its day of the month. */
		startDate: text('start_date').notNull(),
		/** Optional last date; nothing is created after it. */
		endDate: text('end_date'),
		generatedThrough: text('generated_through'),
		active: integer('active', { mode: 'boolean' }).notNull().default(true)
	},
	(t) => [
		index('expense_rules_asset_idx').on(t.assetId),
		check('expense_rules_amount_not_negative', sql`${t.amountCents} >= 0`)
	]
);

// ---------------------------------------------------------------- Saved templates

/**
 * A user's own starter schedule, saved from one of their assets. `items` is JSON in the same
 * shape as the built-in templates (src/lib/templates/maintenance.ts).
 */
export const scheduleTemplates = sqliteTable(
	'schedule_templates',
	{
		...standardColumns(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		/** The asset type it was saved from; offered first for assets of that type. */
		assetType: text('asset_type', { enum: ASSET_TYPES }).notNull(),
		items: text('items').notNull()
	},
	(t) => [index('schedule_templates_user_idx').on(t.userId)]
);

// ---------------------------------------------------------------- API

/**
 * Personal access tokens for the REST API (/api/v1). Only a hash is stored; the token itself
 * is shown once when created. A token acts as its user, with that user's permissions.
 */
export const apiTokens = sqliteTable(
	'api_tokens',
	{
		...standardColumns(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		tokenHash: text('token_hash').notNull().unique(),
		/** The first few characters, so the user can tell tokens apart. Not enough to use one. */
		prefix: text('prefix').notNull(),
		lastUsedAt: text('last_used_at')
	},
	(t) => [index('api_tokens_user_idx').on(t.userId)]
);

// ---------------------------------------------------------------- Specs sheet

/** A group on an asset's Specs tab, e.g. "Fluids and capacities". */
export const specGroups = sqliteTable(
	'spec_groups',
	{
		...standardColumns(),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		position: integer('position').notNull().default(0)
	},
	(t) => [index('spec_groups_asset_idx').on(t.assetId)]
);

/** One fact on the specs sheet: "Engine oil" = "5.7 qt 0W-20". Always entered by the user. */
export const specEntries = sqliteTable(
	'spec_entries',
	{
		...standardColumns(),
		groupId: text('group_id')
			.notNull()
			.references(() => specGroups.id, { onDelete: 'cascade' }),
		label: text('label').notNull(),
		value: text('value').notNull().default(''),
		note: text('note').notNull().default(''),
		position: integer('position').notNull().default(0),
		/** Shown on the asset's Overview tab. */
		pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false)
	},
	(t) => [index('spec_entries_group_idx').on(t.groupId)]
);

/** Links a schedule item to the specs needed for it, e.g. "Engine oil" → capacity and filter. */
export const scheduleItemSpecs = sqliteTable(
	'schedule_item_specs',
	{
		...standardColumns(),
		scheduleItemId: text('schedule_item_id')
			.notNull()
			.references(() => scheduleItems.id, { onDelete: 'cascade' }),
		specEntryId: text('spec_entry_id')
			.notNull()
			.references(() => specEntries.id, { onDelete: 'cascade' })
	},
	(t) => [unique('schedule_item_specs_pair').on(t.scheduleItemId, t.specEntryId)]
);

// ---------------------------------------------------------------- Projects board

export const CARD_TYPES = ['service', 'repair', 'upgrade', 'other'] as const;
export const CARD_PRIORITIES = ['low', 'normal', 'high'] as const;
export const PART_STATUSES = ['to_buy', 'ordered', 'on_hand', 'installed'] as const;

/** A column on an asset's project board. Exactly one is the "done" column. */
export const boardColumns = sqliteTable(
	'board_columns',
	{
		...standardColumns(),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		position: integer('position').notNull().default(0),
		isDone: integer('is_done', { mode: 'boolean' }).notNull().default(false)
	},
	(t) => [index('board_columns_asset_idx').on(t.assetId)]
);

/** Planned work that is not routine maintenance: an upgrade, a repair to get to, a restoration. */
export const projectCards = sqliteTable(
	'project_cards',
	{
		...standardColumns(),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		columnId: text('column_id')
			.notNull()
			.references(() => boardColumns.id, { onDelete: 'cascade' }),
		title: text('title').notNull(),
		/** Markdown. */
		notes: text('notes').notNull().default(''),
		type: text('type', { enum: CARD_TYPES }).notNull().default('other'),
		priority: text('priority', { enum: CARD_PRIORITIES }).notNull().default('normal'),
		targetDate: text('target_date'),
		budgetCents: integer('budget_cents'),
		currency: text('currency').notNull().default('USD'),
		/** Plans a due maintenance task as a card. */
		scheduleItemId: text('schedule_item_id').references(() => scheduleItems.id, {
			onDelete: 'set null'
		}),
		position: integer('position').notNull().default(0),
		tags: text('tags').notNull().default(''),
		/** When the card entered the done column; cleared when reopened. */
		doneAt: text('done_at'),
		/** Send a reminder as the target date nears. Off by default. */
		remind: integer('remind', { mode: 'boolean' }).notNull().default(false),
		/** The service record created when the card was finished, if any. */
		serviceRecordId: text('service_record_id').references(() => serviceRecords.id, {
			onDelete: 'set null'
		})
	},
	(t) => [
		index('project_cards_column_idx').on(t.columnId),
		index('project_cards_asset_idx').on(t.assetId)
	]
);

export const cardChecklistItems = sqliteTable(
	'card_checklist_items',
	{
		...standardColumns(),
		cardId: text('card_id')
			.notNull()
			.references(() => projectCards.id, { onDelete: 'cascade' }),
		text: text('text').notNull(),
		done: integer('done', { mode: 'boolean' }).notNull().default(false),
		position: integer('position').notNull().default(0)
	},
	(t) => [index('card_checklist_card_idx').on(t.cardId)]
);

export const cardParts = sqliteTable(
	'card_parts',
	{
		...standardColumns(),
		cardId: text('card_id')
			.notNull()
			.references(() => projectCards.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		partNumber: text('part_number').notNull().default(''),
		vendor: text('vendor').notNull().default(''),
		link: text('link').notNull().default(''),
		quantity: real('quantity').notNull().default(1),
		/** Cost of one, in cents. */
		costCents: integer('cost_cents'),
		status: text('status', { enum: PART_STATUSES }).notNull().default('to_buy'),
		position: integer('position').notNull().default(0)
	},
	(t) => [index('card_parts_card_idx').on(t.cardId)]
);

export const cardLinks = sqliteTable(
	'card_links',
	{
		...standardColumns(),
		cardId: text('card_id')
			.notNull()
			.references(() => projectCards.id, { onDelete: 'cascade' }),
		url: text('url').notNull(),
		label: text('label').notNull().default(''),
		position: integer('position').notNull().default(0)
	},
	(t) => [index('card_links_card_idx').on(t.cardId)]
);

// ---------------------------------------------------------------- Components

export const COMPONENT_TYPES = [
	'tires',
	'wheelset',
	'chain',
	'battery',
	'brake_pads',
	'fork',
	'shock',
	'other'
] as const;
export const COMPONENT_STATUSES = ['installed', 'shelf', 'retired'] as const;

/**
 * A part with its own life: a tire set, a chain, a battery. `assetId` is the asset it is on,
 * or was last on (while on the shelf or retired); access follows that asset.
 */
export const components = sqliteTable(
	'components',
	{
		...standardColumns(),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		type: text('type', { enum: COMPONENT_TYPES }).notNull().default('other'),
		brand: text('brand').notNull().default(''),
		partNumber: text('part_number').notNull().default(''),
		purchaseDate: text('purchase_date'),
		costCents: integer('cost_cents'),
		currency: text('currency').notNull().default('USD'),
		status: text('status', { enum: COMPONENT_STATUSES }).notNull().default('shelf'),
		retiredDate: text('retired_date'),
		notes: text('notes').notNull().default('')
	},
	(t) => [index('components_asset_idx').on(t.assetId)]
);

/**
 * One stretch of a component on an asset. Use while installed is the difference between the
 * meter values at removal (or now) and at install, per meter, in that meter's own unit.
 */
export const componentInstallations = sqliteTable(
	'component_installations',
	{
		...standardColumns(),
		componentId: text('component_id')
			.notNull()
			.references(() => components.id, { onDelete: 'cascade' }),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		installedDate: text('installed_date').notNull(),
		removedDate: text('removed_date'),
		distanceMeterId: text('distance_meter_id').references(() => meters.id, {
			onDelete: 'set null'
		}),
		distanceStart: real('distance_start'),
		distanceEnd: real('distance_end'),
		hoursMeterId: text('hours_meter_id').references(() => meters.id, { onDelete: 'set null' }),
		hoursStart: real('hours_start'),
		hoursEnd: real('hours_end')
	},
	(t) => [index('component_installations_component_idx').on(t.componentId)]
);

// ---------------------------------------------------------------- Inspections

/** A user's own checklist template, e.g. "Pre-ride check". Built-in starters live in code. */
export const inspectionTemplates = sqliteTable(
	'inspection_templates',
	{
		...standardColumns(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		assetType: text('asset_type', { enum: ASSET_TYPES }),
		/** JSON array of item labels, in order. */
		items: text('items').notNull()
	},
	(t) => [index('inspection_templates_user_idx').on(t.userId)]
);

/** One completed inspection of an asset. */
export const inspections = sqliteTable(
	'inspections',
	{
		...standardColumns(),
		assetId: text('asset_id')
			.notNull()
			.references(() => assets.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		date: text('date').notNull(),
		meterValue: real('meter_value'),
		notes: text('notes').notNull().default('')
	},
	(t) => [index('inspections_asset_idx').on(t.assetId, t.date)]
);

export const INSPECTION_RESULTS = ['pass', 'fail', 'na'] as const;

export const inspectionResults = sqliteTable(
	'inspection_results',
	{
		...standardColumns(),
		inspectionId: text('inspection_id')
			.notNull()
			.references(() => inspections.id, { onDelete: 'cascade' }),
		label: text('label').notNull(),
		result: text('result', { enum: INSPECTION_RESULTS }).notNull(),
		note: text('note').notNull().default(''),
		position: integer('position').notNull().default(0),
		/** The card made to fix a failed item, so it is offered only once. */
		projectCardId: text('project_card_id').references(() => projectCards.id, {
			onDelete: 'set null'
		})
	},
	(t) => [index('inspection_results_inspection_idx').on(t.inspectionId)]
);
