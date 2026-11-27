// Spreadsheets waiting to be imported: the file in DATA_DIR/tmp plus a small JSON with who
// uploaded it and the choices made so far (sheet, header row, column mapping...).

import fs from 'node:fs';
import path from 'node:path';
import { error } from '@sveltejs/kit';
import { getConfig } from '../config.ts';
import { newId } from '../ids.ts';
import type { Settings } from './importer.ts';

export type SheetUpload = {
	userId: string;
	fileName: string;
	file: string;
	settings: Settings | null;
	kind: Settings['kind'];
	assetId: string | null;
};

const dir = () => path.join(getConfig().dataDir, 'tmp');
const metaPath = (id: string) => path.join(dir(), `sheet-${id}.json`);

export function saveSheetUpload(
	userId: string,
	fileName: string,
	bytes: Buffer,
	kind: Settings['kind'],
	assetId: string | null
): string {
	const id = newId();
	fs.mkdirSync(dir(), { recursive: true });
	const file = path.join(dir(), `sheet-${id}.bin`);
	fs.writeFileSync(file, bytes);
	const meta: SheetUpload = { userId, fileName, file, settings: null, kind, assetId };
	fs.writeFileSync(metaPath(id), JSON.stringify(meta));
	return id;
}

export function getSheetUpload(id: string, userId: string): SheetUpload {
	if (!/^[0-9a-f-]{36}$/.test(id) || !fs.existsSync(metaPath(id)))
		error(404, 'This upload has expired. Upload the file again.');
	const meta = JSON.parse(fs.readFileSync(metaPath(id), 'utf8')) as SheetUpload;
	if (meta.userId !== userId) error(404, 'Not found');
	return meta;
}

export function updateSheetSettings(id: string, meta: SheetUpload, settings: Settings): void {
	fs.writeFileSync(metaPath(id), JSON.stringify({ ...meta, settings }));
}

export function discardSheetUpload(id: string, meta: SheetUpload): void {
	fs.rmSync(meta.file, { force: true });
	fs.rmSync(metaPath(id), { force: true });
}
