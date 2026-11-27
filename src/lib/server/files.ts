// Where uploaded files live on disk. Everything is under DATA_DIR/uploads, which is
// never served directly; files are only reachable through routes that check access.

import fs from 'node:fs';
import path from 'node:path';

export function assetUploadDir(dataDir: string, assetId: string): string {
	return path.join(dataDir, 'uploads', 'assets', assetId);
}

export function heroFilePath(
	dataDir: string,
	assetId: string,
	imageId: string,
	variant: 'full' | 'card'
): string {
	return path.join(assetUploadDir(dataDir, assetId), `hero-${imageId}-${variant}.jpg`);
}

/** Removes every file belonging to an asset; used when the asset is deleted. */
export function removeAssetFiles(dataDir: string, assetId: string): void {
	fs.rmSync(assetUploadDir(dataDir, assetId), { recursive: true, force: true });
}

/** Where an attachment's file (or its thumbnail) is stored. */
export function attachmentPath(
	dataDir: string,
	assetId: string,
	attachmentId: string,
	variant: 'original' | 'thumb',
	extension: string
): string {
	const name = variant === 'thumb' ? `${attachmentId}-thumb.jpg` : `${attachmentId}.${extension}`;
	return path.join(assetUploadDir(dataDir, assetId), 'files', name);
}
