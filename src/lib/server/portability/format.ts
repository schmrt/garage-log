// The export file format: which tables travel, in which order, and how each is checked on
// import. Documented for people in docs/EXPORT_FORMAT.md; bump FORMAT_VERSION on any change.

import { createInsertSchema } from 'drizzle-zod';
import type { z } from 'zod';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import {
	assetShares,
	assets,
	attachments,
	expenseCategories,
	expenseRules,
	expenses,
	fuelEntries,
	garagePositions,
	meterReadings,
	meters,
	notificationChannels,
	notificationRoutes,
	scheduleEvents,
	scheduleItems,
	scheduleTemplates,
	serviceLineItems,
	serviceRecords,
	users
} from '../db/schema.ts';

export const FORMAT_NAME = 'garage-log-export';
export const FORMAT_VERSION = 2;

/**
 * Every table an export can hold, parents before children so imports can insert in this
 * order. `instanceOnly` tables travel only in a whole-instance export (and are restored only
 * by a whole-instance restore). Sessions, invites, API tokens and the reminder log never travel.
 */
export const TABLES = [
	{ key: 'users', table: users, instanceOnly: true },
	{ key: 'assets', table: assets, instanceOnly: false },
	{ key: 'meters', table: meters, instanceOnly: false },
	{ key: 'serviceRecords', table: serviceRecords, instanceOnly: false },
	{ key: 'fuelEntries', table: fuelEntries, instanceOnly: false },
	{ key: 'meterReadings', table: meterReadings, instanceOnly: false },
	{ key: 'scheduleItems', table: scheduleItems, instanceOnly: false },
	{ key: 'scheduleEvents', table: scheduleEvents, instanceOnly: false },
	{ key: 'serviceLineItems', table: serviceLineItems, instanceOnly: false },
	{ key: 'expenseRules', table: expenseRules, instanceOnly: false },
	{ key: 'expenses', table: expenses, instanceOnly: false },
	{ key: 'attachments', table: attachments, instanceOnly: false },
	{ key: 'expenseCategories', table: expenseCategories, instanceOnly: false },
	{ key: 'scheduleTemplates', table: scheduleTemplates, instanceOnly: false },
	{ key: 'assetShares', table: assetShares, instanceOnly: true },
	{ key: 'garagePositions', table: garagePositions, instanceOnly: true },
	{ key: 'notificationChannels', table: notificationChannels, instanceOnly: true },
	{ key: 'notificationRoutes', table: notificationRoutes, instanceOnly: true }
] as const satisfies readonly { key: string; table: SQLiteTable; instanceOnly: boolean }[];

export type TableKey = (typeof TABLES)[number]['key'];
export type Row = Record<string, unknown> & { id: string; updatedAt: string };
export type ExportData = Partial<Record<TableKey, Row[]>>;

export type Manifest = {
	format: typeof FORMAT_NAME;
	formatVersion: number;
	appVersion: string;
	exportedAt: string;
	scope: { type: 'asset' | 'user' | 'instance'; includesSecrets: boolean };
	counts: Partial<Record<TableKey, number>>;
};

/**
 * Row checks generated from the database schema itself (drizzle-zod), so the importer always
 * agrees with the tables: types, required columns and allowed values.
 */
export const ROW_SCHEMAS = Object.fromEntries(
	TABLES.map(({ key, table }) => [key, createInsertSchema(table)])
) as unknown as Record<TableKey, z.ZodType>;

/**
 * Brings data from an older format version up to the current one. Each future version adds
 * a step here, so every old export stays importable.
 */
export function upgradeData(data: ExportData, fromVersion: number): ExportData {
	if (fromVersion > FORMAT_VERSION) {
		throw new Error(
			`This file is from a newer version of the app (format ${fromVersion}). Upgrade first.`
		);
	}
	// Version 2 added fuelEntries, expenseRules and scheduleTemplates. A version 1 file simply
	// has none of them, which the importer already treats as empty lists.
	return data;
}
