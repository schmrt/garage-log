// Turns an uploaded photo into the files the app stores: a ~1600 px JPEG and a small card
// thumbnail, upright, with all metadata (including GPS location) removed. Handles iPhone HEIC.

import fs from 'node:fs';
import path from 'node:path';
import decodeHeic from 'heic-decode';
import sharp from 'sharp';
import { UserError } from './errors.ts';
import { heroFilePath } from './files.ts';
import { newId } from './ids.ts';

export const HERO_MAX_BYTES = 15 * 1024 * 1024;
const FULL_WIDTH = 1600;
const CARD_WIDTH = 800;

export type ImageKind = 'jpeg' | 'png' | 'webp' | 'heic';

/**
 * Identifies an image by its first bytes, not its file name or the type the browser
 * claims, so a renamed file cannot slip through. Returns null for anything else.
 */
export function detectImageKind(bytes: Uint8Array): ImageKind | null {
	const ascii = (start: number, end: number) =>
		Buffer.from(bytes.subarray(start, end)).toString('latin1');
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
	if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
	if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
	// HEIC/HEIF: an "ftyp" box at byte 4 with one of the HEIF brands.
	if (ascii(4, 8) === 'ftyp') {
		const brand = ascii(8, 12);
		if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(brand))
			return 'heic';
	}
	return null;
}

/**
 * Loads any accepted image into sharp, already upright.
 * Prebuilt sharp cannot decode HEIC (the HEVC codec is left out for licensing reasons),
 * so HEIC goes through heic-decode (libheif compiled to WebAssembly) first.
 * libheif applies the photo's rotation while decoding.
 */
export async function openUpright(
	bytes: Buffer,
	kind: ImageKind
): Promise<ReturnType<typeof sharp>> {
	if (kind === 'heic') {
		const image = await decodeHeic({ buffer: bytes });
		return sharp(Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength), {
			raw: { width: image.width, height: image.height, channels: 4 }
		});
	}
	// .rotate() with no angle turns the image upright using its EXIF orientation tag.
	return sharp(bytes, { failOn: 'error' }).rotate();
}

/**
 * Re-encodes an upload into the two stored sizes. sharp writes no metadata unless
 * asked, so EXIF, GPS and other tags are dropped from both files.
 */
export async function processHeroImage(bytes: Buffer): Promise<{ full: Buffer; card: Buffer }> {
	if (bytes.length > HERO_MAX_BYTES)
		throw new UserError('That photo is larger than 15 MB.', 'photo');
	const kind = detectImageKind(bytes);
	if (!kind) throw new UserError('Upload a JPEG, PNG, WebP or HEIC photo.', 'photo');

	let upright: Buffer;
	try {
		// Decode once into an upright, lossless PNG so both sizes start from the same pixels.
		const image = await openUpright(bytes, kind);
		upright = await image.flatten({ background: '#ffffff' }).toColourspace('srgb').png().toBuffer();
	} catch {
		throw new UserError('That photo could not be read. Try a different file.', 'photo');
	}

	const encode = (width: number) =>
		sharp(upright)
			.resize({ width, withoutEnlargement: true })
			.jpeg({ quality: 82, mozjpeg: true })
			.toBuffer();
	const [full, card] = await Promise.all([encode(FULL_WIDTH), encode(CARD_WIDTH)]);
	return { full, card };
}

/** Writes both sizes to disk under a new image ID and returns that ID. */
export function saveHeroFiles(
	dataDir: string,
	assetId: string,
	files: { full: Buffer; card: Buffer }
): string {
	const imageId = newId();
	for (const variant of ['full', 'card'] as const) {
		const file = heroFilePath(dataDir, assetId, imageId, variant);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, files[variant]);
	}
	return imageId;
}

export function removeHeroFiles(dataDir: string, assetId: string, imageId: string): void {
	for (const variant of ['full', 'card'] as const) {
		fs.rmSync(heroFilePath(dataDir, assetId, imageId, variant), { force: true });
	}
}
