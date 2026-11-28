// Stored files (receipts, photos, manuals) on an asset, a service record, an expense, a project
// card or an inspection answer.
// Images are turned upright and stripped of metadata; iPhone HEIC becomes JPEG; PDFs are kept as-is.

import fs from 'node:fs';
import path from 'node:path';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import sharp from 'sharp';
import type { Db } from './db/index.ts';
import { attachments, expenses } from './db/schema.ts';
import { UserError } from './errors.ts';
import { assetUploadDir, attachmentPath } from './files.ts';
import { newId } from './ids.ts';
import { detectImageKind, openUpright } from './images.ts';
import { indexAttachment, removeFromIndex } from './search.ts';

export type Attachment = typeof attachments.$inferSelect;

export const ATTACHMENT_MAX_BYTES = 125 * 1024 * 1024;
/** Very large photos are scaled down to this on their longest side; plenty for a receipt. */
const MAX_IMAGE_SIDE = 4096;
const THUMB_SIDE = 400;

const EXTENSION: Record<string, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'application/pdf': 'pdf'
};

export function extensionFor(mimeType: string): string {
	return EXTENSION[mimeType] ?? 'bin';
}

function isPdf(bytes: Uint8Array): boolean {
	return Buffer.from(bytes.subarray(0, 5)).toString('latin1') === '%PDF-';
}

/** Makes a name safe to show and to send in a download header. */
function cleanFileName(name: string, extension: string): string {
	const base = path
		.basename(name)
		.replace(/\.[^.]*$/, '')
		.replace(/[^\p{Letter}\p{Number} ._()-]/gu, '_')
		.slice(0, 100)
		.trim();
	return `${base || 'file'}.${extension}`;
}

/**
 * Checks and converts one uploaded file. Returns what to store: the file bytes, its type,
 * and a thumbnail for images. Files are identified by content, never by name.
 */
export async function prepareFile(
	name: string,
	bytes: Buffer
): Promise<{ fileName: string; mimeType: string; data: Buffer; thumbnail: Buffer | null }> {
	if (bytes.length === 0) throw new UserError(`${name} is empty.`, 'files');
	if (bytes.length > ATTACHMENT_MAX_BYTES)
		throw new UserError(`${name} is larger than 125 MB.`, 'files');

	if (isPdf(bytes)) {
		return {
			fileName: cleanFileName(name, 'pdf'),
			mimeType: 'application/pdf',
			data: bytes,
			thumbnail: null
		};
	}

	const kind = detectImageKind(bytes);
	if (!kind) throw new UserError(`${name} is not a JPEG, PNG, WebP, HEIC or PDF file.`, 'files');

	try {
		const image = await openUpright(bytes, kind);
		// One upright copy, metadata dropped (sharp writes none unless asked), size capped.
		const upright = image.resize({
			width: MAX_IMAGE_SIDE,
			height: MAX_IMAGE_SIDE,
			fit: 'inside',
			withoutEnlargement: true
		});
		let data: Buffer;
		let mimeType: string;
		if (kind === 'png') {
			data = await upright.png().toBuffer();
			mimeType = 'image/png';
		} else if (kind === 'webp') {
			data = await upright.webp({ quality: 85 }).toBuffer();
			mimeType = 'image/webp';
		} else {
			// JPEG stays JPEG; HEIC becomes JPEG and only the JPEG is stored.
			data = await upright.jpeg({ quality: 85, mozjpeg: true }).toBuffer();
			mimeType = 'image/jpeg';
		}
		const thumbnail = await sharp(data)
			.resize({ width: THUMB_SIDE, height: THUMB_SIDE, fit: 'cover' })
			.flatten({ background: '#ffffff' })
			.jpeg({ quality: 75 })
			.toBuffer();
		return { fileName: cleanFileName(name, extensionFor(mimeType)), mimeType, data, thumbnail };
	} catch {
		throw new UserError(`${name} could not be read as an image.`, 'files');
	}
}

export type AttachmentTarget = {
	assetId: string;
	serviceRecordId?: string | null;
	expenseId?: string | null;
	projectCardId?: string | null;
	inspectionResultId?: string | null;
};

/** Saves files to an asset and optionally to one record on it (service, expense, card…). */
export async function addAttachments(
	db: Db,
	dataDir: string,
	target: AttachmentTarget,
	files: { name: string; bytes: Buffer }[],
	tags = ''
): Promise<Attachment[]> {
	// Check every file before writing any, so a bad file in a batch saves nothing.
	const prepared = [];
	for (const f of files) prepared.push(await prepareFile(f.name, f.bytes));

	const saved: Attachment[] = [];
	for (const p of prepared) {
		const id = newId();
		const original = attachmentPath(
			dataDir,
			target.assetId,
			id,
			'original',
			extensionFor(p.mimeType)
		);
		fs.mkdirSync(path.dirname(original), { recursive: true });
		fs.writeFileSync(original, p.data);
		if (p.thumbnail)
			fs.writeFileSync(attachmentPath(dataDir, target.assetId, id, 'thumb', 'jpg'), p.thumbnail);
		const row = db
			.insert(attachments)
			.values({
				id,
				assetId: target.assetId,
				serviceRecordId: target.serviceRecordId ?? null,
				expenseId: target.expenseId ?? null,
				projectCardId: target.projectCardId ?? null,
				inspectionResultId: target.inspectionResultId ?? null,
				fileName: p.fileName,
				mimeType: p.mimeType,
				sizeBytes: p.data.length,
				hasThumbnail: Boolean(p.thumbnail),
				tags
			})
			.returning()
			.get();
		indexAttachment(db, row.id);
		saved.push(row);
	}
	return saved;
}

export function getAttachment(db: Db, attachmentId: string): Attachment | undefined {
	return db.select().from(attachments).where(eq(attachments.id, attachmentId)).get();
}

function removeFiles(dataDir: string, a: Attachment): void {
	fs.rmSync(attachmentPath(dataDir, a.assetId, a.id, 'original', extensionFor(a.mimeType)), {
		force: true
	});
	fs.rmSync(attachmentPath(dataDir, a.assetId, a.id, 'thumb', 'jpg'), { force: true });
}

export function deleteAttachment(
	db: Db,
	dataDir: string,
	assetId: string,
	attachmentId: string
): void {
	const a = getAttachment(db, attachmentId);
	if (!a || a.assetId !== assetId) return;
	db.delete(attachments).where(eq(attachments.id, a.id)).run();
	removeFromIndex(db, 'file', a.id);
	removeFiles(dataDir, a);
}

/**
 * Removes the files of attachments that are about to be deleted along with a service record
 * or expense. Call before deleting the record; the database rows go by cascade.
 */
export function removeFilesFor(
	db: Db,
	dataDir: string,
	by: {
		serviceRecordId?: string;
		expenseId?: string;
		projectCardId?: string;
		inspectionResultIds?: string[];
	}
): void {
	const where = by.serviceRecordId
		? eq(attachments.serviceRecordId, by.serviceRecordId)
		: by.expenseId
			? eq(attachments.expenseId, by.expenseId)
			: by.projectCardId
				? eq(attachments.projectCardId, by.projectCardId)
				: by.inspectionResultIds?.length
					? inArray(attachments.inspectionResultId, by.inspectionResultIds)
					: undefined;
	if (!where) return;
	const rows = db.select().from(attachments).where(where).all();
	for (const a of rows) {
		removeFiles(dataDir, a);
		removeFromIndex(db, 'file', a.id);
	}
}

/** Files on a service record. */
export function listForServiceRecord(db: Db, serviceRecordId: string): Attachment[] {
	return db
		.select()
		.from(attachments)
		.where(eq(attachments.serviceRecordId, serviceRecordId))
		.all();
}

/**
 * Files on an expense, including those on its linked service record, which are stored once
 * and shown in both places.
 */
export function listForExpense(db: Db, expenseId: string): Attachment[] {
	const expense = db.select().from(expenses).where(eq(expenses.id, expenseId)).get();
	if (!expense) return [];
	return db
		.select()
		.from(attachments)
		.where(
			expense.serviceRecordId
				? or(
						eq(attachments.expenseId, expense.id),
						eq(attachments.serviceRecordId, expense.serviceRecordId)
					)
				: eq(attachments.expenseId, expense.id)
		)
		.all();
}

/** Files on a project card. */
export function listForCard(db: Db, cardId: string): Attachment[] {
	return db.select().from(attachments).where(eq(attachments.projectCardId, cardId)).all();
}

/** Photos on an inspection's answers. */
export function listForInspectionResults(db: Db, resultIds: string[]): Attachment[] {
	if (resultIds.length === 0) return [];
	return db
		.select()
		.from(attachments)
		.where(inArray(attachments.inspectionResultId, resultIds))
		.all();
}

/**
 * Copies a stored file to another record (for example a finished card's photos onto its new
 * service record), so deleting one record never deletes the other's files.
 */
export function copyAttachment(
	db: Db,
	dataDir: string,
	source: Attachment,
	target: AttachmentTarget
): Attachment {
	const id = newId();
	const ext = extensionFor(source.mimeType);
	fs.copyFileSync(
		attachmentPath(dataDir, source.assetId, source.id, 'original', ext),
		attachmentPath(dataDir, target.assetId, id, 'original', ext)
	);
	if (source.hasThumbnail)
		fs.copyFileSync(
			attachmentPath(dataDir, source.assetId, source.id, 'thumb', 'jpg'),
			attachmentPath(dataDir, target.assetId, id, 'thumb', 'jpg')
		);
	const row = db
		.insert(attachments)
		.values({
			id,
			assetId: target.assetId,
			serviceRecordId: target.serviceRecordId ?? null,
			expenseId: target.expenseId ?? null,
			projectCardId: target.projectCardId ?? null,
			inspectionResultId: target.inspectionResultId ?? null,
			fileName: source.fileName,
			mimeType: source.mimeType,
			sizeBytes: source.sizeBytes,
			hasThumbnail: source.hasThumbnail,
			tags: source.tags
		})
		.returning()
		.get();
	indexAttachment(db, row.id);
	return row;
}

/** Every file on an asset, newest first, with what it belongs to. */
export function listForAsset(db: Db, assetId: string): Attachment[] {
	return db
		.select()
		.from(attachments)
		.where(eq(attachments.assetId, assetId))
		.all()
		.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

/** Files attached to the asset itself (manuals, photos), not to a record. */
export function listAssetLevel(db: Db, assetId: string): Attachment[] {
	return db
		.select()
		.from(attachments)
		.where(
			and(
				eq(attachments.assetId, assetId),
				isNull(attachments.serviceRecordId),
				isNull(attachments.expenseId),
				isNull(attachments.projectCardId),
				isNull(attachments.inspectionResultId)
			)
		)
		.all();
}

/**
 * Deletes stored files that no database row points to, e.g. left behind by a crash mid-upload.
 * Runs at startup. Only touches the files folders, never hero photos.
 */
export function sweepOrphanFiles(db: Db, dataDir: string): number {
	const root = path.join(dataDir, 'uploads', 'assets');
	if (!fs.existsSync(root)) return 0;
	const known = new Set(
		db
			.select({ id: attachments.id })
			.from(attachments)
			.all()
			.map((r) => r.id)
	);
	let removed = 0;
	for (const assetId of fs.readdirSync(root)) {
		const dir = path.join(assetUploadDir(dataDir, assetId), 'files');
		if (!fs.existsSync(dir)) continue;
		for (const name of fs.readdirSync(dir)) {
			const id = name.replace(/(-thumb)?\.[a-z]+$/, '');
			if (!known.has(id)) {
				fs.rmSync(path.join(dir, name), { force: true });
				removed++;
			}
		}
	}
	return removed;
}

/** Counts for a list of records, for showing a paperclip with a number. */
export function countByServiceRecord(db: Db, recordIds: string[]): Map<string, number> {
	const counts = new Map<string, number>();
	if (recordIds.length === 0) return counts;
	const rows = db
		.select({ id: attachments.serviceRecordId })
		.from(attachments)
		.where(inArray(attachments.serviceRecordId, recordIds))
		.all();
	for (const r of rows) counts.set(r.id!, (counts.get(r.id!) ?? 0) + 1);
	return counts;
}
