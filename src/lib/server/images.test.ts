// Tests for photo processing: type detection by content, rotation, resizing, and that
// location and other metadata never reach the stored files. Includes an iPhone HEIC check.

import fs from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { detectImageKind, processHeroImage } from './images.ts';

/** A 400×200 JPEG with EXIF orientation 6 ("rotate 90° clockwise") and fake GPS tags. */
async function jpegWithExif(): Promise<Buffer> {
	return sharp({ create: { width: 400, height: 200, channels: 3, background: '#c33' } })
		.jpeg()
		.withExif({
			IFD0: { Make: 'TestCam' },
			IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '40/1 0/1 0/1' }
		})
		.withMetadata({ orientation: 6 })
		.toBuffer();
}

describe('detectImageKind', () => {
	it('recognises images by their bytes, not their name', async () => {
		expect(detectImageKind(await jpegWithExif())).toBe('jpeg');
		const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#000' } })
			.png()
			.toBuffer();
		expect(detectImageKind(png)).toBe('png');
		const webp = await sharp(png).webp().toBuffer();
		expect(detectImageKind(webp)).toBe('webp');
		expect(detectImageKind(Buffer.from('%PDF-1.7 not an image'))).toBeNull();
		expect(detectImageKind(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
	});
});

describe('processHeroImage', () => {
	it('turns the photo upright and strips all metadata', async () => {
		const input = await jpegWithExif();
		const inputMeta = await sharp(input).metadata();
		expect(inputMeta.orientation).toBe(6);
		expect(inputMeta.exif).toBeDefined();

		const { full, card } = await processHeroImage(input);
		for (const output of [full, card]) {
			const meta = await sharp(output).metadata();
			expect(meta.format).toBe('jpeg');
			expect(meta.exif).toBeUndefined();
			expect(meta.orientation).toBeUndefined();
			// Rotated 90°, so the landscape input is now portrait.
			expect(meta.height).toBeGreaterThan(meta.width);
		}
	});

	it('shrinks large photos but never enlarges small ones', async () => {
		const big = await sharp({
			create: { width: 4000, height: 3000, channels: 3, background: '#09f' }
		})
			.jpeg()
			.toBuffer();
		const { full, card } = await processHeroImage(big);
		expect((await sharp(full).metadata()).width).toBe(1600);
		expect((await sharp(card).metadata()).width).toBe(800);

		const small = await sharp({
			create: { width: 300, height: 200, channels: 3, background: '#09f' }
		})
			.png()
			.toBuffer();
		expect((await sharp((await processHeroImage(small)).full).metadata()).width).toBe(300);
	});

	it('rejects files that are not images, and broken images', async () => {
		await expect(processHeroImage(Buffer.from('hello'))).rejects.toThrow(/JPEG, PNG/);
		const truncated = (await jpegWithExif()).subarray(0, 40);
		await expect(processHeroImage(Buffer.from(truncated))).rejects.toThrow(/could not be read/);
	});

	// Uses a real iPhone photo if one is available. Point HEIC_SAMPLE at a .heic file to run it.
	// Photos are personal, so none is committed to the repository.
	const sample = process.env.HEIC_SAMPLE;
	it.runIf(sample && fs.existsSync(sample))('converts a real iPhone HEIC photo', async () => {
		const input = fs.readFileSync(sample!);
		expect(detectImageKind(input)).toBe('heic');
		const { full } = await processHeroImage(input);
		const meta = await sharp(full).metadata();
		expect(meta.format).toBe('jpeg');
		expect(meta.width).toBe(1600);
		expect(meta.exif).toBeUndefined();
	});
});
