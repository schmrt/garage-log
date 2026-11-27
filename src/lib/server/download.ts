// Sends a file from disk to the browser as a download, streaming it so large exports and
// backups never sit in memory. Temporary files are deleted once sent.

import fs from 'node:fs';
import { Readable } from 'node:stream';

export function fileDownload(
	file: string,
	downloadName: string,
	options: { deleteAfter: boolean }
): Response {
	const size = fs.statSync(file).size;
	const stream = fs.createReadStream(file);
	if (options.deleteAfter) stream.on('close', () => fs.rmSync(file, { force: true }));
	const safe = downloadName.replace(/[^\w.-]+/g, '-');
	return new Response(Readable.toWeb(stream) as ReadableStream, {
		headers: {
			'content-type': 'application/zip',
			'content-length': String(size),
			'content-disposition': `attachment; filename="${safe}"`
		}
	});
}
